// Read-only inspector for upload jobs and live sessions: finds a job's or a session's folder
// among the many in data/recognition and data/live (live cameras add one job folder per
// vehicle), prints its files and log, and can follow it. Uses the same .env as the API and worker.
import 'dotenv/config';
import { Pool } from 'pg';
import { resolve, join, sep } from 'node:path';
import { readFile, stat } from 'node:fs/promises';
import { spawn } from 'node:child_process';

const args = process.argv.slice(2);
const options = {};
for (let i = 0; i < args.length; i++) {
  const key = args[i];
  const value = args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : undefined;
  if (['--watch', '--list', '--open', '--help'].includes(key)) options[key] = true;
  else if (key === '--session') options[key] = value === undefined ? true : args[++i];
  else if (['--id', '--video'].includes(key) && value !== undefined) options[key] = args[++i];
  else {
    console.error(`Unknown or incomplete option: ${key}. Use --help.`);
    process.exit(1);
  }
}
if (options['--session'] && (options['--id'] || options['--video'])) {
  console.error('--id and --video pick upload jobs; use --session TEXT to pick a live session.');
  process.exit(1);
}

const HELP = `npm run job                          Latest upload job: folder, files and recent log
npm run job -- --watch               Follow that job until it finishes (Ctrl+C to exit)
npm run job -- --open --watch        Open its folder and follow its progress
npm run job -- --video "camboriu"    Latest job whose video name contains this text
npm run job -- --id JOB_ID           Inspect an exact job
npm run job -- --list                List the 20 latest upload jobs
npm run job -- --session             Latest live session: folder, log and latest vehicles
npm run job -- --session "Pizza"     Latest session of a camera whose name contains this text
                                     (or the session with this ID)
--watch, --open and --list work with --session too; --watch then prints each new vehicle.
This command only reads data; it does not create, stop or delete anything.`;

const TERMINAL_SESSION = ['ended', 'stopped', 'failed', 'interrupted'];
const root = resolve(process.env.PLATE_DATA_DIR ?? 'data');
const safePath = (key) => {
  const target = resolve(root, key);
  if (!target.startsWith(root + sep)) throw new Error('Invalid storage path.');
  return target;
};
const exists = async (file) => Boolean(await stat(file).catch(() => null));
const tail = (text, lines = 10) => text.trim().split(/\r?\n/).slice(-lines).join('\n');
const appended = (previous, current) =>
  current.startsWith(previous) ? current.slice(previous.length).trim() : tail(current);
const clock = () => new Date().toLocaleTimeString();

let stopped = false;
let wake;
const stop = () => {
  stopped = true;
  wake?.();
};
const pause = (ms) =>
  new Promise((done) => {
    const timer = setTimeout(done, ms);
    wake = () => {
      clearTimeout(timer);
      done();
    };
  }).finally(() => (wake = undefined));

async function openFolder(folder, missing) {
  if (!(await exists(folder))) return console.log(missing);
  const command =
    process.platform === 'win32'
      ? 'explorer.exe'
      : process.platform === 'darwin'
        ? 'open'
        : 'xdg-open';
  await new Promise((done, reject) => {
    const child = spawn(command, [folder], { detached: true, stdio: 'ignore', windowsHide: true });
    child.once('error', reject);
    child.once('spawn', () => {
      child.unref();
      done();
    });
  });
}

async function printPaths(paths, missing) {
  for (const [label, file] of Object.entries(paths))
    console.log(`${label}: ${file}${(await exists(file)) ? '' : ` (${missing})`}`);
}

async function showJob(pool) {
  const values = [];
  const conditions = ['j.live_session_id IS NULL'];
  if (options['--id']) {
    values.push(options['--id']);
    conditions.push(`j.id=$${values.length}`);
  }
  if (options['--video']) {
    values.push(options['--video']);
    conditions.push(`strpos(lower(m.original_name), lower($${values.length}::text)) > 0`);
  }
  const select = `SELECT j.id,j.status,j.stage,j.progress,j.created_at,j.error_code,
    m.original_name,m.storage_key FROM recognition_jobs j
    JOIN media_assets m ON m.id=j.media_id`;
  const { rows } = await pool.query(
    `${select} WHERE ${conditions.join(' AND ')}
    ORDER BY j.created_at DESC,j.id DESC LIMIT 20`,
    values,
  );
  if (!rows.length) return console.log('No matching upload jobs.');
  if (options['--list'])
    return console.table(
      rows.map((j) => ({
        id: j.id,
        video: j.original_name,
        status: j.status,
        created: j.created_at.toLocaleString(),
      })),
    );
  let job = rows[0];
  const folder = safePath(`recognition/${job.id}`);
  console.log(`Video: ${job.original_name}`);
  console.log(`Job: ${job.id}`);
  console.log(`Created: ${job.created_at.toLocaleString()}`);
  const paths = {
    Folder: folder,
    Video: safePath(job.storage_key),
    Progress: join(folder, 'progress.json'),
    'Job log': join(folder, 'worker.log'),
    Keyframes: join(folder, 'tracking', 'keyframes'),
    Crops: join(folder, 'tracking', 'tracks'),
    Result: join(folder, 'recognition-result.json'),
  };
  await printPaths(paths, 'not created yet');
  if (options['--open'])
    await openFolder(
      folder,
      'Folder is not created yet; the worker creates it when it starts the job.',
    );
  console.log('Keyframes and crops are written after tracking has read the whole video.');
  const log = await readFile(paths['Job log'], 'utf8').catch(() => '');
  if (log) console.log(`\nRecent job log:\n${tail(log)}`);
  // A job run inside the shared live host logs here too; the host's own messages (model
  // loading) are in host.log.
  if (log.includes('[host]')) {
    const hostLog = join(root, 'live', 'host.log');
    console.log(
      `Host log (model loading): ${hostLog}${(await exists(hostLog)) ? '' : ' (file not found)'}`,
    );
  }
  console.log('');
  let previousLog = log;
  let previousStatus = '';
  for (;;) {
    const p = job.progress ?? {};
    const percent =
      p.expected_frames > 0 && p.decoded_frames != null
        ? ` (${((100 * p.decoded_frames) / p.expected_frames).toFixed(1)}% tracking)`
        : '';
    const status = `${job.status} / ${job.stage ?? '-'}${percent}${job.error_code ? ` / ${job.error_code}` : ''}`;
    const details = Object.keys(p).length ? `\n${JSON.stringify(p)}` : '';
    if (status + details !== previousStatus) {
      console.log(`[${clock()}] ${status}${details}`);
      previousStatus = status + details;
    }
    const currentLog = await readFile(paths['Job log'], 'utf8').catch(() => previousLog);
    if (currentLog !== previousLog) {
      console.log(appended(previousLog, currentLog));
      previousLog = currentLog;
    }
    if (!options['--watch'] || stopped || ['succeeded', 'failed'].includes(job.status)) break;
    await pause(2000);
    if (stopped) break;
    const next = await pool.query(`${select} WHERE j.id=$1`, [job.id]);
    if (!next.rows.length) return console.log('Job no longer exists.');
    job = next.rows[0];
  }
}

async function showSession(pool) {
  const text = options['--session'] === true ? null : options['--session'];
  const select = `SELECT l.id,l.status,l.created_at,l.started_at,l.finished_at,l.error_code,
    l.error_message,l.tracks_count,l.pipeline_snapshot->>'id' AS pipeline,s.name AS camera
    FROM live_sessions l JOIN stream_sources s ON s.id=l.stream_source_id`;
  const { rows } = await pool.query(
    `${select} WHERE $1::text IS NULL OR l.id=$1 OR strpos(lower(s.name), lower($1)) > 0
    ORDER BY l.created_at DESC,l.id DESC LIMIT 20`,
    [text],
  );
  if (!rows.length) return console.log('No matching live sessions.');
  if (options['--list'])
    return console.table(
      rows.map((l) => ({
        id: l.id,
        camera: l.camera,
        status: l.status,
        started: (l.started_at ?? l.created_at).toLocaleString(),
        vehicles: l.tracks_count,
      })),
    );
  let session = rows[0];
  const folder = safePath(`live/${session.id}`);
  console.log(`Camera: ${session.camera}`);
  console.log(`Session: ${session.id}`);
  console.log(`Model: ${session.pipeline ?? '-'}`);
  console.log(
    `Started: ${(session.started_at ?? session.created_at).toLocaleString()}${session.finished_at ? `, finished: ${session.finished_at.toLocaleString()}` : ''}`,
  );
  const paths = {
    Folder: folder,
    Settings: join(folder, 'payload.json'),
    'Session log': join(folder, 'live.log'),
    Recording: join(folder, 'record'),
  };
  await printPaths(paths, 'not created');
  if (options['--open'])
    await openFolder(
      folder,
      'Folder is not created yet; the worker creates it when the session starts.',
    );
  const log = await readFile(paths['Session log'], 'utf8').catch(() => '');
  console.log(log.trim() ? `\nRecent session log:\n${tail(log)}` : '\nThe session log is empty.');
  // Each vehicle becomes a job folder in data/recognition; its "track" event names it.
  const vehicles = async (after, limit) =>
    (
      await pool.query(
        `SELECT id,payload->>'text' AS text,payload->>'job_id' AS job,
        payload->>'confidence' AS confidence,created_at FROM live_session_events
        WHERE session_id=$1 AND event_type='track' AND id>$2 ORDER BY id DESC LIMIT $3`,
        [session.id, after, limit],
      )
    ).rows.reverse();
  const print = (v) =>
    console.log(
      `  ${v.created_at.toLocaleTimeString()}  ${(v.text || '?').padEnd(8)} ${v.confidence ? Number(v.confidence).toFixed(2) : ' -  '}  ${v.job ? safePath(`recognition/${v.job}`) : ''}`,
    );
  const latest = await vehicles(0, 10);
  console.log(
    `\nVehicles: ${session.tracks_count}${latest.length ? `; the latest, each a folder in data/recognition:` : ''}`,
  );
  latest.forEach(print);
  let last = latest.at(-1)?.id ?? 0;
  console.log('');
  let previousLog = log;
  let previousStatus = '';
  for (;;) {
    const status = `${session.status}${session.error_code ? ` / ${session.error_code}` : ''}${session.error_message ? `: ${session.error_message}` : ''}`;
    if (status !== previousStatus) {
      console.log(`[${clock()}] ${status} · ${session.tracks_count} vehicles`);
      previousStatus = status;
    }
    const currentLog = await readFile(paths['Session log'], 'utf8').catch(() => previousLog);
    if (currentLog !== previousLog) {
      console.log(appended(previousLog, currentLog));
      previousLog = currentLog;
    }
    if (!options['--watch'] || stopped || TERMINAL_SESSION.includes(session.status)) break;
    await pause(2000);
    if (stopped) break;
    for (const vehicle of await vehicles(last, 100)) {
      print(vehicle);
      last = vehicle.id;
    }
    const next = await pool.query(`${select} WHERE l.id=$1`, [session.id]);
    if (!next.rows.length) return console.log('Session no longer exists.');
    session = next.rows[0];
  }
}

if (options['--help']) console.log(HELP);
else {
  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    connectionTimeoutMillis: 5000,
  });
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
  try {
    await (options['--session'] ? showSession(pool) : showJob(pool));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  } finally {
    process.off('SIGINT', stop);
    process.off('SIGTERM', stop);
    await pool.end();
  }
}
