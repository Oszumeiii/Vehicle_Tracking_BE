// Read-only inspector for upload jobs: finds a job's folder among the many in
// data/recognition (live cameras add one per track), prints its files and log, and can
// follow its progress. Uses the same .env as the API and worker.
import 'dotenv/config';
import { Pool } from 'pg';
import { resolve, join, sep } from 'node:path';
import { readFile, stat } from 'node:fs/promises';
import { spawn } from 'node:child_process';

const args = process.argv.slice(2);
const options = {};
for (let i = 0; i < args.length; i++) {
  const key = args[i];
  if (['--watch', '--list', '--open', '--help'].includes(key)) options[key] = true;
  else if (['--id', '--video'].includes(key) && args[i + 1] && !args[i + 1].startsWith('--')) {
    options[key] = args[++i];
  } else {
    console.error(`Unknown or incomplete option: ${key}. Use --help.`);
    process.exit(1);
  }
}

if (options['--help']) {
  console.log(`npm run job                         Latest upload job: folder, files and recent log
npm run job -- --watch               Follow that job until it finishes (Ctrl+C to exit)
npm run job -- --open --watch        Open its folder and follow its progress
npm run job -- --video "camboriu"    Latest job whose video name contains this text
npm run job -- --id JOB_ID           Inspect an exact job
npm run job -- --list                List the 20 latest upload jobs
Options --video / --id can be combined with --watch or --list.
This command only reads data; it does not create, stop or delete jobs.`);
} else {
  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    connectionTimeoutMillis: 5000,
  });
  const root = resolve(process.env.PLATE_DATA_DIR ?? 'data');
  const safePath = (key) => {
    const target = resolve(root, key);
    if (!target.startsWith(root + sep)) throw new Error('Invalid job storage path.');
    return target;
  };
  const exists = async (file) => Boolean(await stat(file).catch(() => null));
  const tail = (text, lines = 10) => text.trim().split(/\r?\n/).slice(-lines).join('\n');
  let stopped = false;
  let wake;
  const stop = () => {
    stopped = true;
    wake?.();
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
  try {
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
    if (!rows.length) {
      console.log('No matching upload jobs.');
    } else if (options['--list']) {
      console.table(
        rows.map((j) => ({
          id: j.id,
          video: j.original_name,
          status: j.status,
          created: j.created_at.toLocaleString(),
        })),
      );
    } else {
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
      for (const [label, file] of Object.entries(paths))
        console.log(`${label}: ${file}${(await exists(file)) ? '' : ' (not created yet)'}`);
      if (options['--open']) {
        if (await exists(folder)) {
          const command =
            process.platform === 'win32'
              ? 'explorer.exe'
              : process.platform === 'darwin'
                ? 'open'
                : 'xdg-open';
          await new Promise((done, reject) => {
            const child = spawn(command, [folder], {
              detached: true,
              stdio: 'ignore',
              windowsHide: true,
            });
            child.once('error', reject);
            child.once('spawn', () => {
              child.unref();
              done();
            });
          });
        } else
          console.log('Folder is not created yet; the worker creates it when it starts the job.');
      }
      console.log('Keyframes and crops are written after tracking has read the whole video.');
      const log = await readFile(paths['Job log'], 'utf8').catch(() => '');
      if (log) console.log(`\nRecent job log:\n${tail(log)}`);
      // A job run inside the shared live host logs here too; the host's own messages (model
      // loading, live sessions) are in host.log.
      if (log.includes('[host]')) {
        const hostLog = join(root, 'live', 'host.log');
        const older = join(root, 'live', 'host.old.log');
        console.log(
          `Host log (model loading, live sessions): ${hostLog}${(await exists(hostLog)) ? '' : ' (file not found)'}`,
        );
        if (await exists(older)) console.log(`Older host log: ${older}`);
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
          console.log(`[${new Date().toLocaleTimeString()}] ${status}${details}`);
          previousStatus = status + details;
        }
        const currentLog = await readFile(paths['Job log'], 'utf8').catch(() => previousLog);
        if (currentLog !== previousLog) {
          console.log(
            currentLog.startsWith(previousLog)
              ? currentLog.slice(previousLog.length).trim()
              : tail(currentLog),
          );
          previousLog = currentLog;
        }
        if (!options['--watch'] || stopped || ['succeeded', 'failed'].includes(job.status)) break;
        await new Promise((done) => {
          const timer = setTimeout(done, 2000);
          wake = () => {
            clearTimeout(timer);
            done();
          };
        });
        wake = undefined;
        if (stopped) break;
        const next = await pool.query(`${select} WHERE j.id=$1`, [job.id]);
        if (!next.rows.length) {
          console.log('Job no longer exists.');
          break;
        }
        job = next.rows[0];
      }
    }
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  } finally {
    process.off('SIGINT', stop);
    process.off('SIGTERM', stop);
    await pool.end();
  }
}
