import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

const mode = process.argv[2] === 'start' ? 'start' : 'dev';
const rootDir = process.cwd();
const nextBin = resolve(rootDir, 'node_modules', 'next', 'dist', 'bin', 'next');
const goBinary = resolve(
  rootDir,
  'bin',
  process.platform === 'win32' ? 'airway-server.exe' : 'airway-server'
);
const goPort = process.env.GO_PORT || '8081';

const children = [];
let shuttingDown = false;

function hasGoToolchain() {
  const probe = spawnSync('go', ['version'], { stdio: 'ignore' });
  return !probe.error && probe.status === 0;
}

function prefixStream(stream, tag, target) {
  let buffer = '';
  stream.setEncoding('utf8');
  stream.on('data', (chunk) => {
    buffer += chunk;
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() ?? '';
    for (const line of lines) {
      target.write(`[${tag}] ${line}\n`);
    }
  });
  stream.on('end', () => {
    if (buffer.length > 0) {
      target.write(`[${tag}] ${buffer}\n`);
    }
  });
}

function shutdown(exitCode = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  for (const child of children) {
    if (!child.killed) {
      child.kill('SIGTERM');
    }
  }
  setTimeout(() => process.exit(exitCode), 250).unref();
}

function launch(tag, command, args, { env = process.env, optional = false } = {}) {
  const child = spawn(command, args, {
    cwd: rootDir,
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  prefixStream(child.stdout, tag, process.stdout);
  prefixStream(child.stderr, tag, process.stderr);

  child.on('error', (err) => {
    if (optional) {
      process.stdout.write(
        `[${tag}] unavailable (${err.message}); continuing with embedded Next.js backend\n`
      );
      return;
    }
    process.stderr.write(`[${tag}] failed to start: ${err.message}\n`);
    shutdown(1);
  });

  child.on('exit', (code) => {
    if (shuttingDown) return;
    if (optional) {
      process.stdout.write(
        `[${tag}] exited with code ${code ?? 0}; Next.js embedded backend remains active\n`
      );
      return;
    }
    process.stderr.write(`[${tag}] exited with code ${code ?? 0}\n`);
    shutdown(code ?? 0);
  });

  children.push(child);
  return child;
}

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));

const goEnv = {
  ...process.env,
  GO_PORT: goPort,
};

let goStarted = false;
if (mode === 'start' && existsSync(goBinary)) {
  launch('go', goBinary, [], { env: goEnv, optional: true });
  goStarted = true;
} else if (hasGoToolchain()) {
  launch('go', 'go', ['-C', 'backend', 'run', '.'], { env: goEnv, optional: true });
  goStarted = true;
} else {
  process.stdout.write(
    '[go] Go toolchain not found in this runtime; Next.js embedded backend will serve /api/go/*\n'
  );
}

const nextEnv = {
  ...process.env,
  ...(goStarted && !process.env.GO_BACKEND_URL
    ? { GO_BACKEND_URL: `http://127.0.0.1:${goPort}` }
    : {}),
};

launch('next', process.execPath, [nextBin, mode, '-H', '0.0.0.0', '-p', '3000'], {
  env: nextEnv,
  optional: false,
});
