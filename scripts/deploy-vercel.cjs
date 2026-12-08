/* eslint-disable @typescript-eslint/no-require-imports -- plain Node CommonJS script, not app code */
// Deploys a folder to a Vercel project on the bhupeesh-p team through Composio (the Vercel CLI on
// this Mac is logged into another account). Uploads every file in <filelist> by SHA, then creates a
// production deployment. Secrets never pass through here: env vars live in the Vercel project.
//
//   node scripts/deploy-vercel.cjs <root> <filelist> <project>
//   PROJECT_SETTINGS='{"framework":"nextjs"}' for Earning AI; LinkedIn OS uses its vercel.json.
//
// <filelist>: one path per line relative to <root> (./ prefix optional). Never list .env* or *.local.
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { execFile, execFileSync } = require('child_process');

const [root, list, project] = process.argv.slice(2);
if (!root || !list || !project) {
  console.error('usage: node scripts/deploy-vercel.cjs <root> <filelist> <project>');
  process.exit(2);
}
const C = path.join(os.homedir(), '.local/bin/composio');
const ACCOUNT = 'vercel_trio-shame';
const TEAM = 'team_qe0SHXAc3PTLGLo6UnvrSOzP';

const files = fs.readFileSync(list, 'utf8').split('\n').filter(Boolean).map((f) => f.replace(/^\.\//, ''));
const unsafe = files.filter((f) => /(^|\/)\.env/.test(f) || f.endsWith('.local'));
if (unsafe.length) {
  console.error('refusing to upload secret files:', unsafe.join(' '));
  process.exit(1);
}

const manifest = [];
const upload = (rel) =>
  new Promise((resolve) => {
    const buf = fs.readFileSync(path.join(root, rel));
    const sha = crypto.createHash('sha1').update(buf).digest('hex');
    const attempt = (n) =>
      execFile(
        C,
        ['execute', 'VERCEL_UPLOAD_FILE', '--account', ACCOUNT, '--file', './' + rel, '-d', JSON.stringify({ teamId: TEAM })],
        { cwd: root, encoding: 'utf8', maxBuffer: 1e7 },
        (_err, out) => {
          let ok = false;
          try {
            const d = JSON.parse(out);
            ok = d.successful && d.data.file_digest === sha;
          } catch {}
          if (!ok && n < 2) return attempt(n + 1);
          manifest.push({ file: rel, sha, size: buf.length, ok });
          resolve();
        },
      );
    attempt(0);
  });

(async () => {
  const queue = [...files];
  await Promise.all(Array.from({ length: 6 }, async () => { while (queue.length) await upload(queue.shift()); }));
  const failed = manifest.filter((m) => !m.ok);
  console.log('uploaded', manifest.length - failed.length, 'failed', failed.length, failed.map((f) => f.file).join(' '));
  if (failed.length) process.exit(1);

  const body = {
    name: project,
    project,
    teamId: TEAM,
    target: 'production',
    forceNew: '1',
    skipAutoDetectionConfirmation: '1',
    files: manifest.map(({ file, sha, size }) => ({ file, sha, size })),
    ...(process.env.PROJECT_SETTINGS ? { projectSettings: JSON.parse(process.env.PROJECT_SETTINGS) } : {}),
  };
  const tmp = path.join(os.tmpdir(), `deploy-${project}-${process.pid}.json`);
  fs.writeFileSync(tmp, JSON.stringify(body));
  let out;
  try {
    out = execFileSync(C, ['execute', 'VERCEL_CREATE_DEPLOYMENT', '--account', ACCOUNT, '-d', '@' + tmp], { encoding: 'utf8', maxBuffer: 1e7 });
  } catch (e) {
    out = e.stdout || '';
  } finally {
    fs.rmSync(tmp, { force: true });
  }
  const d = JSON.parse(out);
  const p = d.data || {};
  console.log('deploy', d.successful, String(d.error || '').slice(0, 300), p.id, p.url, p.alias);
  if (!d.successful) process.exit(1);
})();
