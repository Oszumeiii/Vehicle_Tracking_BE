import { ApiProperty } from '@nestjs/swagger';

// These classes describe the JSON already returned by the controllers. They do
// not transform responses or expose internal storage keys and model paths.
const nullableText = { type: String, nullable: true } as const;
const nullableNumber = { type: Number, nullable: true } as const;
const dateTime = { type: String, format: 'date-time' } as const;
const nullableDateTime = { ...dateTime, nullable: true } as const;
const integer = { type: 'integer', minimum: 0 } as const;
// Why a read matched match=fuzzy (plate-match matchReason).
export const MATCH_REASONS = ['same', 'alternative', 'confusable', 'near'] as const;
const nullableInteger = { ...integer, nullable: true } as const;
const boundingBox = {
  type: 'array',
  items: { type: 'number' },
  minItems: 4,
  maxItems: 4,
  nullable: true,
  description: '[x1, y1, x2, y2] in source-image pixels',
} as const;

export class UserResponse {
  @ApiProperty() id!: string;
  @ApiProperty({ format: 'email' }) email!: string;
  @ApiProperty() display_name!: string;
  @ApiProperty({ enum: ['admin', 'user'] }) role!: string;
  @ApiProperty() is_active!: boolean;
  @ApiProperty(dateTime) created_at!: string;
}

export class LoginResponse {
  @ApiProperty() access_token!: string;
  @ApiProperty({ enum: ['bearer'] }) token_type!: string;
  @ApiProperty(dateTime) expires_at!: string;
}

export class AssetTokenResponse {
  @ApiProperty({
    description:
      'Signed token for image and video URLs (`?asset_token=`); ends with the session or after PLATE_ASSET_TOKEN_MINUTES.',
  })
  asset_token!: string;
  @ApiProperty(dateTime) expires_at!: string;
}

export class CameraLocationResponse {
  @ApiProperty({ type: 'number', minimum: -90, maximum: 90 }) latitude!: number;
  @ApiProperty({ type: 'number', minimum: -180, maximum: 180 }) longitude!: number;
  @ApiProperty({ ...nullableText, description: 'Place name' }) name!: string | null;
  @ApiProperty({ ...nullableInteger, description: 'Compass direction the camera faces (0-359)' })
  heading!: number | null;
}

export class MediaResponse {
  @ApiProperty() id!: string;
  @ApiProperty({ description: 'Alias of id; use this value when creating a recognition job.' })
  media_id!: string;
  @ApiProperty() owner_id!: string;
  @ApiProperty() original_name!: string;
  @ApiProperty({ enum: ['image', 'video'] }) media_type!: string;
  @ApiProperty() mime_type!: string;
  @ApiProperty(integer) size_bytes!: number;
  @ApiProperty({ minLength: 64, maxLength: 64 }) sha256!: string;
  @ApiProperty({ ...nullableInteger, minimum: 1 }) width!: number | null;
  @ApiProperty({ ...nullableInteger, minimum: 1 }) height!: number | null;
  @ApiProperty({ ...nullableNumber, minimum: 0 }) duration_seconds!: number | null;
  @ApiProperty(dateTime) uploaded_at!: string;
  @ApiProperty({ description: 'Authenticated relative URL of the original image or video.' })
  content_url!: string;
  @ApiProperty({
    ...nullableDateTime,
    description:
      'When the footage was filmed (its first frame); with it, results join plate journeys.',
  })
  recorded_at!: string | null;
  @ApiProperty({
    type: CameraLocationResponse,
    nullable: true,
    description: 'Where the footage was filmed; null until set.',
  })
  location!: CameraLocationResponse | null;
  @ApiProperty({
    required: false,
    description:
      'Upload only: true when the same user had already uploaded this exact file; the existing media is returned and the new bytes are dropped.',
  })
  duplicate?: boolean;
}

export class AcceptedJobResponse {
  @ApiProperty() job_id!: string;
  @ApiProperty({ enum: ['queued'] }) status!: string;
  @ApiProperty() status_url!: string;
}

const confidenceStatus = {
  type: String,
  enum: ['readable', 'low_confidence', 'unreadable'],
  nullable: true,
  description:
    'Live tracks only: readable when the OCR confidence reaches the session threshold. Advisory.',
} as const;
const zones = {
  type: 'array',
  maxItems: 16,
  items: {
    type: 'array',
    items: { type: 'number', minimum: 0, maximum: 1 },
    minItems: 4,
    maxItems: 4,
  },
  description:
    'Normalized [x1, y1, x2, y2] frame rectangles; detections centred inside are ignored (e.g. a fixed street sign).',
} as const;

/** Fields shared by a live track's job and its search results. */
class LiveTrackFields {
  @ApiProperty({ ...nullableText, description: 'Set for live tracks; media_id is then null.' })
  live_session_id!: string | null;
  @ApiProperty({
    ...nullableDateTime,
    description: 'Approximate wall time of the first observation.',
  })
  captured_from!: string | null;
  @ApiProperty(nullableDateTime) captured_to!: string | null;
  @ApiProperty(confidenceStatus) confidence_status!: string | null;
  @ApiProperty({
    ...nullableText,
    description: 'Earlier live track (job) probably showing the same vehicle. Advisory.',
  })
  duplicate_of_job_id!: string | null;
  @ApiProperty({
    ...nullableText,
    description:
      'Vehicle sighting: live tracks of the same plate on one camera within PLATE_LIVE_SIGHTING_MINUTES share it.',
  })
  sighting_id!: string | null;
}

export class JobResponse extends LiveTrackFields {
  @ApiProperty(nullableText) media_type!: string | null;
  @ApiProperty(nullableNumber) media_duration_seconds!: number | null;
  @ApiProperty(nullableText) media_original_name!: string | null;
  @ApiProperty() id!: string;
  @ApiProperty({ ...nullableText, description: 'Uploaded source; null for live tracks.' })
  media_id!: string | null;
  @ApiProperty({ ...nullableText, description: 'Track key inside the live session.' })
  live_track_key!: string | null;
  @ApiProperty({ description: 'A watchlist matched this live track; retention keeps it.' })
  alerted!: boolean;
  @ApiProperty({ ...nullableInteger, description: 'Stored evidence of a live track, in bytes.' })
  evidence_bytes!: number | null;
  @ApiProperty({
    ...nullableDateTime,
    description: 'When retention pruned the track to one keyframe (crops are kept).',
  })
  evidence_pruned_at!: string | null;
  @ApiProperty({ enum: ['detect_only', 'recognize'] }) job_kind!: string;
  @ApiProperty({ enum: ['scene', 'plate_crop'] }) input_mode!: string;
  @ApiProperty({ enum: ['queued', 'running', 'succeeded', 'failed'] }) status!: string;
  @ApiProperty({ description: 'Current processing stage; no estimated percentage is implied.' })
  stage!: string;
  @ApiProperty({
    type: 'object',
    additionalProperties: true,
    nullable: true,
    description:
      'Counters of the running stage, e.g. detection_tracking `{step, decoded_frames, expected_frames, sampled_frames, candidates, active_tracks, rejected}` or recognition `{done, total}`; updated about every 2 s.',
  })
  progress!: Record<string, unknown> | null;
  @ApiProperty({ type: 'object', additionalProperties: true }) statistics!: Record<string, unknown>;
  @ApiProperty(dateTime) created_at!: string;
  @ApiProperty(nullableDateTime) started_at!: string | null;
  @ApiProperty(nullableDateTime) finished_at!: string | null;
  @ApiProperty(nullableText) error_code!: string | null;
  @ApiProperty(nullableText) error_message!: string | null;
  @ApiProperty(nullableText) pipeline_id!: string | null;
  @ApiProperty(nullableText) pipeline_version!: string | null;
  @ApiProperty({ type: String, enum: ['prepare', 'recognize'], nullable: true })
  pipeline_task!: string | null;
  @ApiProperty() status_url!: string;
}

export class PipelineModelsResponse {
  @ApiProperty(nullableText) detector!: string | null;
  @ApiProperty(nullableText) recognizer!: string | null;
}

export class PipelineResponse {
  @ApiProperty() id!: string;
  @ApiProperty({ enum: ['prepare', 'recognize'] }) task!: string;
  @ApiProperty() name!: string;
  @ApiProperty() version!: string;
  @ApiProperty({ type: [String], enum: ['image', 'video'], isArray: true }) media_types!: string[];
  @ApiProperty({ type: [String], enum: ['scene', 'plate_crop'], isArray: true })
  input_modes!: string[];
  @ApiProperty({ description: 'Can run a live camera session (five-frame joint OCR).' })
  live!: boolean;
  @ApiProperty({
    type: [String],
    description:
      "Former ids of a renamed profile; a camera's auto_settings.pipeline_id may still hold one.",
  })
  aliases!: string[];
  @ApiProperty({ description: 'Required server-side configuration and model files are present.' })
  ready!: boolean;
  @ApiProperty(nullableText) unavailable_reason!: string | null;
  @ApiProperty({ type: PipelineModelsResponse }) models!: PipelineModelsResponse;
  @ApiProperty(nullableText) preprocessing_version!: string | null;
}

export class AppearanceResponse {
  @ApiProperty({ ...nullableText, required: false }) media_type?: string | null;
  @ApiProperty({ ...nullableNumber, required: false }) media_duration_seconds?: number | null;
  @ApiProperty({ ...nullableText, required: false }) media_original_name?: string | null;
  @ApiProperty({ ...nullableText, required: false }) primary_detection_id?: string | null;
  @ApiProperty({ ...boundingBox, required: false }) primary_bbox?: number[] | null;
  @ApiProperty({ ...boundingBox, required: false }) primary_crop_bbox?: number[] | null;
  @ApiProperty() id!: string;
  @ApiProperty() job_id!: string;
  @ApiProperty({
    ...nullableText,
    description: 'Track identifier within this job, not a vehicle identity.',
  })
  source_track_id!: string | null;
  @ApiProperty(nullableInteger) first_frame!: number | null;
  @ApiProperty(nullableInteger) last_frame!: number | null;
  @ApiProperty(nullableNumber) start_seconds!: number | null;
  @ApiProperty(nullableNumber) end_seconds!: number | null;
  @ApiProperty(nullableText) machine_text!: string | null;
  @ApiProperty({ enum: ['readable', 'ambiguous', 'unreadable', 'not_run'] })
  machine_status!: string;
  @ApiProperty({
    ...nullableInteger,
    maximum: 5,
    description:
      'Number of agreeing independent OCR readings. Null for joint multiframe inference.',
  })
  agreement_count!: number | null;
  @ApiProperty({
    type: String,
    nullable: true,
    enum: ['single_image', 'per_crop_majority', 'joint_multiframe'],
    description:
      'How the machine prediction was produced; null when recognition was not run or historical provenance is unknown.',
  })
  recognition_method!: string | null;
  @ApiProperty({
    ...nullableText,
    description:
      'Latest review conclusion, otherwise machine text. Null for rejected/unreadable results.',
  })
  effective_text!: string | null;
  @ApiProperty({ enum: ['pending', 'confirmed', 'corrected', 'unreadable', 'rejected'] })
  review_status!: string;
  @ApiProperty(integer) revision!: number;
}

export class SearchResultResponse extends AppearanceResponse {
  @ApiProperty({ enum: ['upload', 'live'] }) origin!: string;
  @ApiProperty(nullableText) media_id!: string | null;
  @ApiProperty(nullableDateTime) uploaded_at!: string | null;
  @ApiProperty(nullableText) stream_source_id!: string | null;
  @ApiProperty(nullableText) live_session_id!: string | null;
  @ApiProperty(nullableDateTime) captured_from!: string | null;
  @ApiProperty(nullableDateTime) captured_to!: string | null;
  @ApiProperty(confidenceStatus) confidence_status!: string | null;
  @ApiProperty(nullableText) duplicate_of_job_id!: string | null;
  @ApiProperty(nullableText) sighting_id!: string | null;
  @ApiProperty({ ...integer, required: false, description: 'group_by=sighting only.' })
  sighting_count?: number;
  @ApiProperty({ ...nullableDateTime, required: false, description: 'group_by=sighting only.' })
  first_seen?: string | null;
  @ApiProperty({ ...nullableDateTime, required: false, description: 'group_by=sighting only.' })
  last_seen?: string | null;
  @ApiProperty({
    ...integer,
    required: false,
    description: 'match=fuzzy only: characters changed from the query (0 = exact).',
  })
  match_distance?: number;
  @ApiProperty({
    type: 'number',
    required: false,
    description:
      'match=fuzzy only: how likely the read is the searched plate, lower first (results come in this order): 0 same, 1 - match_probability alternative, 1.5 confusable, 2 near.',
  })
  match_score?: number;
  @ApiProperty({
    enum: [...MATCH_REASONS],
    required: false,
    description:
      'match=fuzzy only. same: the plate, or its other Brazilian format (ABC1234 = ABC1C34); alternative: the model weighed the plate as an alternative reading (unreviewed reads); confusable: one character off by a pair the OCR models often confuse (e.g. 6/8, H/M); near: any other near read.',
  })
  match_reason?: string;
  @ApiProperty({
    ...nullableNumber,
    required: false,
    minimum: 0,
    maximum: 1,
    description:
      'match=fuzzy only: probability the model gave the plate as an alternative reading (relative to the decoder beam, not calibrated); null unless match_reason=alternative.',
  })
  match_probability?: number | null;
  @ApiProperty({
    type: () => [LookalikeChangeResponse],
    required: false,
    description:
      'match=similar only: the characters of the searched plate this read has as a look-alike (match_distance counts them).',
  })
  match_changes?: LookalikeChangeResponse[];
  @ApiProperty({
    type: Number,
    nullable: true,
    description:
      'Plate confidence of a live read (compared with the camera threshold); null for uploads.',
  })
  confidence!: number | null;
}

const sessionStatuses = [
  'queued',
  'starting',
  'running',
  'reconnecting',
  'stopping',
  'stopped',
  'ended',
  'failed',
  'interrupted',
];

export class LiveSessionResponse {
  @ApiProperty() id!: string;
  @ApiProperty() stream_source_id!: string;
  @ApiProperty() requested_by!: string;
  @ApiProperty({ enum: sessionStatuses }) status!: string;
  @ApiProperty(nullableText) pipeline_id!: string | null;
  @ApiProperty(nullableText) pipeline_version!: string | null;
  @ApiProperty({
    type: 'object',
    additionalProperties: true,
    description: 'min_confidence, max_track_seconds and the exclude_zones in use.',
  })
  settings!: Record<string, unknown>;
  @ApiProperty({
    type: 'object',
    additionalProperties: true,
    description: 'Latest live process counters (frames read/dropped, lag, active tracks).',
  })
  stats!: Record<string, unknown>;
  @ApiProperty(nullableDateTime) stats_at!: string | null;
  @ApiProperty(integer) tracks_count!: number;
  @ApiProperty(nullableDateTime) stop_requested_at!: string | null;
  @ApiProperty(dateTime) created_at!: string;
  @ApiProperty(nullableDateTime) started_at!: string | null;
  @ApiProperty(nullableDateTime) finished_at!: string | null;
  @ApiProperty(nullableText) error_code!: string | null;
  @ApiProperty(nullableText) error_message!: string | null;
  @ApiProperty({ description: "Search URL listing this session's tracks." }) results_url!: string;
  @ApiProperty({
    ...integer,
    required: false,
    description: 'Stored evidence of the session in bytes (single and list reads).',
  })
  evidence_bytes?: number;
}

export class StreamSourceResponse {
  @ApiProperty() id!: string;
  @ApiProperty() owner_id!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ enum: ['youtube', 'file', 'rtsp', 'media'] }) source_type!: string;
  @ApiProperty({
    ...nullableText,
    description: 'source_type media: the uploaded video the camera replays as if live.',
  })
  media_id!: string | null;
  @ApiProperty({
    description: 'source_type media: replay forever; otherwise a session ends after one pass.',
  })
  replay_loop!: boolean;
  @ApiProperty({
    description:
      'YouTube link; for a demo camera the video path under demo-videos; for an IP camera the RTSP URL with its password replaced by ***.',
  })
  url!: string;
  @ApiProperty(zones) exclude_zones!: number[][];
  @ApiProperty({
    type: CameraLocationResponse,
    nullable: true,
    description: 'Where the camera is; null until set.',
  })
  location!: CameraLocationResponse | null;
  @ApiProperty({
    type: [Number],
    nullable: true,
    description: 'Detection region [x1, y1, x2, y2] (normalized); null = whole frame.',
  })
  detect_roi!: number[] | null;
  @ApiProperty({ ...nullableText, description: 'YouTube video id; null for channel links.' })
  video_id!: string | null;
  @ApiProperty({
    ...nullableText,
    description:
      'Privacy-enhanced player URL for embedding the stream next to its detections. The player runs a few seconds apart from recognition.',
  })
  embed_url!: string | null;
  @ApiProperty({ description: 'The worker keeps a session running (auto restart).' })
  always_on!: boolean;
  @ApiProperty({
    type: 'object',
    additionalProperties: true,
    description: 'pipeline_id, min_confidence, max_track_seconds and max_height for auto sessions.',
  })
  auto_settings!: Record<string, unknown>;
  @ApiProperty({
    ...nullableInteger,
    description: 'Prune tracks to one keyframe after; null keeps.',
  })
  keyframe_retention_hours!: number | null;
  @ApiProperty({ ...nullableInteger, description: 'Delete unprotected tracks after; null keeps.' })
  track_retention_days!: number | null;
  @ApiProperty(dateTime) created_at!: string;
  @ApiProperty(dateTime) updated_at!: string;
  @ApiProperty({ type: LiveSessionResponse, nullable: true })
  active_session!: LiveSessionResponse | null;
  @ApiProperty({
    ...nullableDateTime,
    description:
      'A 24/7 camera backing off after short sessions: when the worker starts the next one. Null otherwise.',
  })
  auto_restart_at!: string | null;
}

export class LiveEventResponse {
  @ApiProperty({ description: 'Increasing event id.' }) id!: string;
  @ApiProperty({ enum: ['status', 'error', 'track_rejected', 'track', 'alert'] })
  event_type!: string;
  @ApiProperty({ type: 'object', additionalProperties: true }) payload!: Record<string, unknown>;
  @ApiProperty(dateTime) created_at!: string;
}

export class TrackEventPayload {
  @ApiProperty() job_id!: string;
  @ApiProperty({ description: 'Result (appearance) id for detail, review and evidence.' })
  result_id!: string;
  @ApiProperty({ description: 'Track key inside the session, e.g. e000-t000042.' }) track!: string;
  @ApiProperty(nullableText) text!: string | null;
  @ApiProperty(confidenceStatus) confidence_status!: string;
  @ApiProperty(nullableNumber) confidence!: number | null;
  @ApiProperty(dateTime) captured_from!: string;
  @ApiProperty(dateTime) captured_to!: string;
  @ApiProperty(nullableText) duplicate_of_job_id!: string | null;
  @ApiProperty() sighting_id!: string;
  @ApiProperty({
    enum: ['stream', 'received', 'recorded'],
    description:
      'stream: broadcast clock (HLS program date-time); received: when frames arrived; recorded: an uploaded video replayed as live, at its filming time (recorded_at) + offset.',
  })
  capture_clock!: string;
  @ApiProperty({
    type: [String],
    minItems: 5,
    maxItems: 5,
    description: 'Ordered detection ids; fetch crops from /detections/{id}/artifacts/crop.',
  })
  detection_ids!: string[];
}

export class AlertEventPayload {
  @ApiProperty() watchlist_id!: string;
  @ApiProperty({ description: 'Watched plate.' }) watch_plate!: string;
  @ApiProperty({ description: 'User whose watchlist matched; only they receive the alert.' })
  owner_id!: string;
  @ApiProperty({ description: 'Plate read on the camera.' }) plate!: string;
  @ApiProperty({ enum: [0, 1], description: 'Edit distance between the two plates.' })
  distance!: number;
  @ApiProperty() job_id!: string;
  @ApiProperty() result_id!: string;
  @ApiProperty() stream_source_id!: string;
  @ApiProperty(confidenceStatus) confidence_status!: string;
  @ApiProperty(dateTime) captured_from!: string;
}

export class WatchlistResponse {
  @ApiProperty() id!: string;
  @ApiProperty() owner_id!: string;
  @ApiProperty({ description: 'Display name of the owner.' }) owner_name!: string;
  @ApiProperty({ description: 'Normalized plate (uppercase, no spaces/hyphens).' }) plate!: string;
  @ApiProperty(nullableText) note!: string | null;
  @ApiProperty({ enum: ['stolen', 'wanted', 'suspect', 'vip', 'other'] }) reason!: string;
  @ApiProperty({ enum: ['low', 'normal', 'high'] }) priority!: string;
  @ApiProperty({ ...nullableDateTime, description: 'No alerts after this time; null: never.' })
  expires_at!: string | null;
  @ApiProperty({ description: 'expires_at has passed: the entry no longer alerts.' })
  expired!: boolean;
  @ApiProperty({ description: 'Alerts everyone who sees the camera (set by administrators).' })
  shared!: boolean;
  @ApiProperty({ description: 'The caller may change or remove it.' }) can_edit!: boolean;
  @ApiProperty(dateTime) created_at!: string;
  @ApiProperty(nullableDateTime) updated_at!: string | null;
}

export class NotificationChannelResponse {
  @ApiProperty() id!: string;
  @ApiProperty({ enum: ['telegram', 'webhook'] }) kind!: string;
  @ApiProperty({ description: 'Telegram chat id, or the webhook URL.' }) target!: string;
  @ApiProperty(nullableText) label!: string | null;
  @ApiProperty({
    enum: ['low', 'normal', 'high'],
    description: 'Only alerts of entries at least this urgent are sent here.',
  })
  min_priority!: string;
  @ApiProperty() enabled!: boolean;
  @ApiProperty(dateTime) created_at!: string;
  @ApiProperty(nullableDateTime) last_sent_at!: string | null;
  @ApiProperty({ ...nullableText, description: 'Why the last send failed (cleared by a success).' })
  last_error!: string | null;
  @ApiProperty(nullableDateTime) last_error_at!: string | null;
}

export class CreatedWebhookResponse extends NotificationChannelResponse {
  @ApiProperty({
    description:
      'Shown only now: each request carries X-Plate-Signature = sha256=HMAC-SHA256(secret, body) in hex.',
  })
  secret!: string;
}

class TelegramAvailability {
  @ApiProperty({ description: 'A bot is configured (PLATE_TELEGRAM_BOT_TOKEN).' })
  configured!: boolean;
}

class WebhookAvailability {
  @ApiProperty({ description: 'The caller may add webhooks (administrators).' }) allowed!: boolean;
}

export class NotificationChannelListResponse {
  @ApiProperty({ type: [NotificationChannelResponse] }) items!: NotificationChannelResponse[];
  @ApiProperty({ type: TelegramAvailability }) telegram!: TelegramAvailability;
  @ApiProperty({ type: WebhookAvailability }) webhook!: WebhookAvailability;
}

export class TelegramLinkResponse {
  @ApiProperty({
    description: 'Open it and press Start in Telegram: that chat then gets the alerts.',
  })
  url!: string;
  @ApiProperty() bot_username!: string;
  @ApiProperty(dateTime) expires_at!: string;
}

export class ChannelTestResponse {
  @ApiProperty() ok!: boolean;
  @ApiProperty(nullableText) error!: string | null;
  @ApiProperty() delivery_id!: string;
}

export class AlertDeliveryResponse {
  @ApiProperty() id!: string;
  @ApiProperty() channel_id!: string;
  @ApiProperty({ enum: ['telegram', 'webhook'] }) channel_kind!: string;
  @ApiProperty(nullableText) channel_label!: string | null;
  @ApiProperty({ enum: ['alert', 'test'] }) kind!: string;
  @ApiProperty(nullableText) plate!: string | null;
  @ApiProperty({ enum: ['low', 'normal', 'high'], nullable: true }) priority!: string | null;
  @ApiProperty({ enum: ['pending', 'sent', 'failed'] }) status!: string;
  @ApiProperty(integer) attempts!: number;
  @ApiProperty(nullableText) last_error!: string | null;
  @ApiProperty(dateTime) created_at!: string;
  @ApiProperty(nullableDateTime) sent_at!: string | null;
}

export const streamZones = zones;

export class LookalikeChangeResponse {
  @ApiProperty({ ...integer, description: 'Place of the character in the plate (0 = first).' })
  index!: number;
  @ApiProperty({ description: 'The character of the searched plate.' }) from!: string;
  @ApiProperty({ description: 'What the read has there instead.' }) to!: string;
  @ApiProperty({
    type: 'integer',
    nullable: true,
    description:
      'Rank of the pair among the characters the OCR models confuse most (1 = most); null when it is not one.',
  })
  rank!: number | null;
  @ApiProperty({
    description:
      'The other Brazilian format of the same plate (ABC1234 = ABC1C34): not a misread, not counted as a change.',
  })
  mercosul!: boolean;
}

export class CandidateResponse {
  @ApiProperty({ description: 'A reading of the plate.' }) text!: string;
  @ApiProperty({
    minimum: 0,
    maximum: 1,
    description:
      'Its share of the probability of the readings in the decoder beam (softmax of their scores): ranks them, not calibrated. On ICPR, alternatives at 30-50% were the true plate 31% of the time.',
  })
  probability!: number;
}

export class DecodingResponse {
  @ApiProperty({ enum: ['greedy', 'beam_plain', 'beam_filter', 'beam_constrained'] })
  decoder!: string;
  @ApiProperty({ ...integer, minimum: 1 }) beam_width!: number;
  @ApiProperty({ description: 'Whether test-time augmentation views were averaged.' })
  use_tta!: boolean;
  @ApiProperty({ description: 'Decoder output; equals raw_text.' }) plate_text!: string;
  @ApiProperty({ description: 'Greedy CTC text before beam search.' }) greedy_text!: string;
  @ApiProperty({
    description: 'plate_text matches Brazilian LLLDDDD or Mercosul LLLDLDD format.',
  })
  format_valid!: boolean;
  @ApiProperty({
    minimum: 0,
    maximum: 1,
    description: 'Geometric mean probability of emitted greedy symbols; heuristic, not calibrated.',
  })
  greedy_symbol_confidence!: number;
  @ApiProperty({ ...nullableNumber, description: 'CTC beam log score; null for greedy.' })
  beam_log_score!: number | null;
  @ApiProperty({
    ...nullableNumber,
    minimum: 0,
    maximum: 1,
    description:
      'exp(beam_log_score / length): relative ranking score used by the notebook threshold (0.80). Not a probability of correctness.',
  })
  beam_confidence_proxy!: number | null;
  @ApiProperty({
    type: [CandidateResponse],
    required: false,
    description:
      'Readings the decoder weighed, plate_text first, at most 5; empty for the greedy decoder. Absent on reads made before alternatives were kept.',
  })
  candidates?: CandidateResponse[];
}

export class PredictionResponse {
  @ApiProperty() id!: string;
  @ApiProperty() detection_id!: string;
  @ApiProperty({ description: 'Prediction input variant, e.g. original or enhanced.' })
  variant!: string;
  @ApiProperty(nullableText) raw_text!: string | null;
  @ApiProperty(nullableText) normalized_text!: string | null;
  @ApiProperty({ ...nullableNumber, minimum: 0, maximum: 1 }) ocr_score!: number | null;
  @ApiProperty({ type: 'array', items: { type: 'number', minimum: 0, maximum: 1 }, nullable: true })
  character_scores!: number[] | null;
  @ApiProperty({
    type: DecodingResponse,
    nullable: true,
    description: 'CTC decoder evidence; null when the recognizer does not report it.',
  })
  decoding!: DecodingResponse | null;
  @ApiProperty({ ...nullableNumber, minimum: 0 }) latency_ms!: number | null;
  @ApiProperty(dateTime) created_at!: string;
}

export class DetectionResponse {
  @ApiProperty() id!: string;
  @ApiProperty() appearance_id!: string;
  @ApiProperty(integer) selected_order!: number;
  @ApiProperty(nullableInteger) frame_index!: number | null;
  @ApiProperty(nullableNumber) timestamp_seconds!: number | null;
  @ApiProperty(nullableText) timestamp_source!: string | null;
  @ApiProperty(boundingBox) bbox!: number[] | null;
  @ApiProperty(boundingBox) crop_bbox!: number[] | null;
  @ApiProperty({ ...nullableNumber, minimum: 0, maximum: 1 }) detection_score!: number | null;
  @ApiProperty({ ...nullableInteger, minimum: 1 }) crop_width!: number | null;
  @ApiProperty({ ...nullableInteger, minimum: 1 }) crop_height!: number | null;
  @ApiProperty() crop_url!: string;
  @ApiProperty(nullableText) frame_url!: string | null;
  @ApiProperty(nullableText) enhanced_url!: string | null;
  @ApiProperty({ type: [PredictionResponse] }) predictions!: PredictionResponse[];
}

export class JointPredictionResponse {
  @ApiProperty() id!: string;
  @ApiProperty() appearance_id!: string;
  @ApiProperty({ description: 'Input variant used by the joint recognizer.' }) variant!: string;
  @ApiProperty(nullableText) raw_text!: string | null;
  @ApiProperty(nullableText) normalized_text!: string | null;
  @ApiProperty({ ...nullableNumber, minimum: 0, maximum: 1 }) ocr_score!: number | null;
  @ApiProperty({ type: 'array', items: { type: 'number', minimum: 0, maximum: 1 }, nullable: true })
  character_scores!: number[] | null;
  @ApiProperty({
    type: 'array',
    minItems: 5,
    maxItems: 5,
    items: { type: 'string', nullable: true },
    description:
      'Evidence detection IDs in model input order; aligned with frame_weights. A null entry indicates unavailable evidence provenance.',
  })
  detection_ids!: (string | null)[];
  @ApiProperty({
    type: 'array',
    minItems: 5,
    maxItems: 5,
    items: { type: 'number', minimum: 0, maximum: 1 },
    nullable: true,
    description:
      'Model quality-fusion weights for the five input frames, not detector confidence or independent OCR votes.',
  })
  frame_weights!: number[] | null;
  @ApiProperty({
    type: DecodingResponse,
    nullable: true,
    description: 'CTC decoder evidence; null when the recognizer does not report it.',
  })
  decoding!: DecodingResponse | null;
  @ApiProperty({ ...nullableNumber, minimum: 0 }) latency_ms!: number | null;
  @ApiProperty(dateTime) created_at!: string;
}

export class ReviewResponse {
  @ApiProperty() id!: string;
  @ApiProperty() appearance_id!: string;
  @ApiProperty() reviewer_id!: string;
  @ApiProperty({ enum: ['confirm', 'correct', 'unreadable', 'reject'] }) action!: string;
  @ApiProperty(nullableText) corrected_text!: string | null;
  @ApiProperty(nullableText) note!: string | null;
  @ApiProperty({ ...integer, minimum: 1 }) revision!: number;
  @ApiProperty(dateTime) created_at!: string;
}

export class ResultDetailResponse extends AppearanceResponse {
  @ApiProperty({ type: [DetectionResponse] }) detections!: DetectionResponse[];
  @ApiProperty({
    type: [JointPredictionResponse],
    description:
      'Joint appearance predictions; empty when recognition was performed independently per crop or not run.',
  })
  predictions!: JointPredictionResponse[];
  @ApiProperty({ type: [ReviewResponse] }) reviews!: ReviewResponse[];
}

export class ErrorResponse {
  @ApiProperty({
    oneOf: [
      { type: 'string' },
      { type: 'array', items: { type: 'string' } },
      {
        type: 'array',
        items: {
          type: 'object',
          required: ['path', 'message'],
          properties: {
            path: { type: 'array', items: { oneOf: [{ type: 'string' }, { type: 'integer' }] } },
            message: { type: 'string' },
          },
        },
      },
    ],
  })
  detail!: string | string[] | { path: (string | number)[]; message: string }[];
}
