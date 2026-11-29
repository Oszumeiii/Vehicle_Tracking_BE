import { Controller, Get, Param, Query, Req, UseGuards } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiParam,
  ApiProperty,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { z } from 'zod';
import { Database } from '../database/database';
import { Actor, checkDates, instant } from '../common/http';
import { JOB_OWNER, JOB_SOURCES, LATEST_UPLOAD_RUN } from '../common/ownership';
import { ApiFailures, ApiTimeRange } from '../common/openapi';
import { LookalikeChangeResponse } from '../common/api-models';
import { AuthGuard } from '../auth/auth.guard';
import { AuditLog } from '../audit/audit';
import { plateQuery, plateTwins } from './plate-match';
import { Change, changesBetween, LOOKALIKE_PAIRS, readingVariants, validPlate } from './lookalikes';

type Row = Record<string, any>;

// One audit row per plate and user in this window: pages refresh the summary as reads arrive.
const AUDIT_MINUTES = 10;

const id = z.string().min(1).max(64);
const similarQuery = z
  .object({
    stream_source_id: id.optional(),
    job_id: id.optional(),
    result_id: id.optional(),
    captured_from: instant,
    captured_to: instant,
  })
  .strict();

class SimilarSeenResponse {
  @ApiProperty({
    type: 'integer',
    description: 'Reads of it (and its other Brazilian format) in the scope; 0: not seen.',
  })
  reads!: number;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) last_seen!: string | null;
  @ApiProperty({ type: String, nullable: true, description: 'Its latest read, for the evidence.' })
  result_id!: string | null;
  @ApiProperty({ type: String, nullable: true }) primary_detection_id!: string | null;
  @ApiProperty({
    type: Number,
    nullable: true,
    description:
      'Where its latest read starts in the video (a replay camera or an upload), in seconds.',
  })
  start_seconds!: number | null;
}

class SimilarExactResponse extends SimilarSeenResponse {
  @ApiProperty({ description: 'The searched plate.' }) plate!: string;
}

class SimilarVariantResponse extends SimilarSeenResponse {
  @ApiProperty({ description: 'Another way the plate could have been read.' }) plate!: string;
  @ApiProperty({
    enum: ['model', 'lookalike'],
    description:
      'model: a reading the OCR decoder weighed for result_id (BE #95); lookalike: one character replaced by the one it is confused with most (LOOKALIKE_PAIRS).',
  })
  source!: 'model' | 'lookalike';
  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'model: its share of the decoder beam.',
  })
  probability!: number | null;
  @ApiProperty({ type: [LookalikeChangeResponse], description: 'The characters it changes.' })
  changes!: LookalikeChangeResponse[];
  @ApiProperty({
    type: 'integer',
    nullable: true,
    description:
      'Rank of the confused pair (1 = confused most) when it changes one look-alike character.',
  })
  rank!: number | null;
}

class LookalikePairResponse {
  @ApiProperty({ description: 'Two characters, sorted ("68" is 6 and 8).' }) pair!: string;
  @ApiProperty({ type: 'integer', description: '1 = confused most.' }) rank!: number;
  @ApiProperty({
    type: 'integer',
    description: 'Substitutions on the ICPR validation tracks (2 models).',
  })
  icpr!: number;
  @ApiProperty({ type: 'integer', description: 'Disagreements on the Balneário Camboriú footage.' })
  camera!: number;
}

class SimilarResponse {
  @ApiProperty() plate!: string;
  @ApiProperty({ type: SimilarExactResponse, description: 'The plate itself in the scope.' })
  exact!: SimilarExactResponse;
  @ApiProperty({
    type: [SimilarVariantResponse],
    description:
      "Other readings, the model's first (most likely first), then the look-alikes (most confused first).",
  })
  variants!: SimilarVariantResponse[];
  @ApiProperty({
    type: [String],
    description:
      'Every spelling looked up, both Brazilian formats (to recognise new reads as they arrive).',
  })
  spellings!: string[];
  @ApiProperty({ type: [LookalikePairResponse], description: 'The look-alike pairs used.' })
  pairs!: LookalikePairResponse[];
}

@ApiTags('Results and review')
@ApiFailures(401, 422)
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller('api/v2')
export class SimilarController {
  constructor(
    private db: Database,
    private audit: AuditLog,
  ) {}

  /**
   * The other ways a plate could have been read, and which of them were read in one camera or
   * one processed video: the model's own alternatives for a read (result_id), then the plate
   * with one character replaced by the one the OCR models confuse most (6/8, I/T, H/M...).
   * Reads the actor may see; reads reviewed as rejected or unreadable are left out.
   */
  @Get('plates/:plate/similar')
  @ApiResponse({ status: 200, type: SimilarResponse })
  @ApiParam({ name: 'plate', description: 'Plate text; spaces, hyphens and dots are ignored.' })
  @ApiQuery({
    name: 'stream_source_id',
    required: false,
    description: 'Count reads of this camera only.',
  })
  @ApiQuery({
    name: 'job_id',
    required: false,
    description: 'Count reads of this recognition of a video only.',
  })
  @ApiQuery({
    name: 'result_id',
    required: false,
    description:
      'A read of the plate: its model alternatives come first (and the search is not audited).',
  })
  @ApiTimeRange('captured_from', 'captured_to')
  async similar(@Req() req: { user: Actor }, @Param('plate') raw: string, @Query() input: unknown) {
    const q = similarQuery.parse(input);
    checkDates(q.captured_from, q.captured_to);
    const plate = plateQuery(raw);
    const model = q.result_id ? await this.modelReadings(req.user, q.result_id, plate) : [];
    const sameAs = (a: string, b: string) => plateTwins(a).includes(b);
    const readings = [
      ...model.map((reading) => ({
        plate: reading.text,
        source: 'model' as const,
        probability: reading.probability,
        changes: changesBetween(plate, reading.text),
      })),
      ...readingVariants(plate)
        .filter((reading) => !model.some((other) => sameAs(other.text, reading.plate)))
        .map((reading) => ({
          plate: reading.plate,
          source: 'lookalike' as const,
          probability: null,
          changes: [reading.change],
        })),
    ];
    const spellings = [
      ...new Set([plate, ...readings.map((reading) => reading.plate)].flatMap(plateTwins)),
    ];
    const values: unknown[] = [req.user.role === 'admin', req.user.id, spellings];
    const clauses = [
      JOB_OWNER,
      "a.review_status NOT IN ('rejected','unreadable')",
      'a.effective_text=ANY($3::text[])',
    ];
    // A given recognition of a video counts even if it is not the latest; otherwise only the
    // latest recognition of each video does, as on the Results page.
    if (q.job_id) {
      values.push(q.job_id);
      clauses.push(`j.id=$${values.length}`);
    } else clauses.push('(j.live_session_id IS NOT NULL OR latest.id IS NOT NULL)');
    for (const [value, sql] of [
      [q.stream_source_id, 's.stream_source_id='],
      [q.captured_from, 'j.captured_from>='],
      [q.captured_to, 'j.captured_from<='],
    ] as const)
      if (value !== undefined) {
        values.push(value);
        clauses.push(`${sql}$${values.length}`);
      }
    const at =
      'coalesce(j.captured_from,m.recorded_at+make_interval(secs=>a.start_seconds),m.uploaded_at)';
    const { rows } = await this.db.query(
      `SELECT a.effective_text AS plate, count(*)::int AS reads, max(${at}) AS last_seen,
        (array_agg(a.id ORDER BY ${at} DESC NULLS LAST, a.id DESC))[1] AS result_id,
        (array_agg(a.start_seconds ORDER BY ${at} DESC NULLS LAST, a.id DESC))[1] AS start_seconds
      FROM plate_appearances a JOIN ${JOB_SOURCES} ON j.id=a.job_id
      LEFT JOIN ${LATEST_UPLOAD_RUN} latest ON latest.id=j.id
      WHERE ${clauses.join(' AND ')}
      GROUP BY a.effective_text`,
      values,
    );
    const detections = new Map<string, string>(
      (
        await this.db.query(
          `SELECT DISTINCT ON (appearance_id) appearance_id, id FROM plate_detections
          WHERE appearance_id=ANY($1::text[]) ORDER BY appearance_id, selected_order, id`,
          [rows.map((row) => row.result_id)],
        )
      ).rows.map((row) => [row.appearance_id, row.id]),
    );
    const byText = new Map<string, Row>(rows.map((row) => [row.plate, row]));
    // A plate and its other Brazilian format are one vehicle: their reads add up.
    const seen = (text: string) => {
      const found = plateTwins(text)
        .map((spelling) => byText.get(spelling))
        .filter((row): row is Row => Boolean(row));
      if (!found.length)
        return {
          reads: 0,
          last_seen: null,
          result_id: null,
          primary_detection_id: null,
          start_seconds: null,
        };
      const latest = found.reduce((a, b) => ((b.last_seen ?? 0) > (a.last_seen ?? 0) ? b : a));
      return {
        reads: found.reduce((sum, row) => sum + row.reads, 0),
        last_seen: latest.last_seen ? (latest.last_seen as Date).toISOString() : null,
        result_id: latest.result_id as string,
        primary_detection_id: detections.get(latest.result_id) ?? null,
        start_seconds: latest.start_seconds === null ? null : Number(latest.start_seconds),
      };
    };
    if (!q.result_id) await this.recordSearch(req, plate, q);
    return {
      plate,
      exact: { plate, ...seen(plate) },
      variants: readings.map((reading) => ({
        ...reading,
        rank: oneRank(reading.changes),
        ...seen(reading.plate),
      })),
      spellings,
      pairs: LOOKALIKE_PAIRS,
    };
  }

  /**
   * The readings the OCR decoder weighed for a read besides the one it chose (plate_candidates,
   * kept from 2 %), most likely first: not the plate itself or its other format, valid plates
   * when the plate is one, the two formats of one plate once.
   */
  private async modelReadings(actor: Actor, resultId: string, plate: string) {
    const { rows } = await this.db.query(
      `SELECT pc.text, pc.probability FROM plate_candidates pc
        JOIN plate_appearances a ON a.id=pc.appearance_id JOIN ${JOB_SOURCES} ON j.id=a.job_id
      WHERE pc.appearance_id=$3 AND ${JOB_OWNER} ORDER BY pc.probability DESC, pc.rank`,
      [actor.role === 'admin', actor.id, resultId],
    );
    const strict = validPlate(plate);
    const taken = new Set(plateTwins(plate));
    const readings: { text: string; probability: number }[] = [];
    for (const row of rows) {
      if ((strict && !validPlate(row.text)) || plateTwins(row.text).some((text) => taken.has(text)))
        continue;
      plateTwins(row.text).forEach((text) => taken.add(text));
      readings.push({ text: row.text, probability: Number(row.probability) });
    }
    return readings;
  }

  /** The search goes to the audit log, once per plate and user every AUDIT_MINUTES. */
  private async recordSearch(
    req: { user: Actor },
    plate: string,
    scope: { stream_source_id?: string; job_id?: string },
  ) {
    const recent = await this.db.query(
      `SELECT 1 FROM audit_log WHERE user_id=$1 AND action='results.search'
        AND details->>'plate'=$2 AND details->>'match'='similar'
        AND created_at > now() - make_interval(mins => $3) LIMIT 1`,
      [req.user.id, plate, AUDIT_MINUTES],
    );
    if (!recent.rows.length)
      await this.audit.record(req, 'results.search', {
        details: {
          plate,
          match: 'similar',
          stream_source_id: scope.stream_source_id,
          job_id: scope.job_id,
        },
      });
  }
}

/** The rank of the look-alike pair when a reading changes exactly one character, else null. */
function oneRank(changes: Change[]) {
  const real = changes.filter((change) => !change.mercosul);
  return real.length === 1 ? real[0].rank : null;
}
