#!/usr/bin/env node
import { execFileSync, spawn } from 'node:child_process';
import {
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const ROOT_DIR = resolve(__dirname, '..');
const COMPOSE_FILE = resolve(ROOT_DIR, 'infra', 'docker', 'docker-compose.yml');
const ENV_FILE = resolve(ROOT_DIR, '.env');
const LOG_DIR = resolve(ROOT_DIR, 'logs', 'dev-launcher');
const PIDS_FILE = resolve(LOG_DIR, 'pids.json');

const INFRA_SERVICES = ['postgres', 'redis', 's3'];

const APPS = [
  {
    id: 'api',
    label: 'NestJS API',
    filter: '@philpzo/api',
    rootScript: 'dev:api',
    defaultPort: 4000,
    portEnvKey: 'API_PORT',
    healthPath: '/api/v1/health',
    readyPath: '/api/v1/ready',
    urlLabel: null,
  },
  {
    id: 'customer-web',
    label: 'Customer Storefront',
    filter: '@philpzo/customer-web',
    rootScript: 'dev:web',
    defaultPort: 3000,
    portEnvKey: null,
    healthPath: '/',
    readyPath: null,
    urlLabel: 'Customer Storefront',
  },
  {
    id: 'vendor-portal',
    label: 'Vendor Portal',
    filter: '@philpzo/vendor-portal',
    rootScript: 'dev:vendor',
    defaultPort: 3001,
    portEnvKey: null,
    healthPath: '/',
    readyPath: null,
    urlLabel: 'Vendor Portal',
  },
  {
    id: 'admin-console',
    label: 'Admin Console',
    filter: '@philpzo/admin-console',
    rootScript: 'dev:admin',
    defaultPort: 3002,
    portEnvKey: null,
    healthPath: '/',
    readyPath: null,
    urlLabel: 'Admin Console',
  },
  {
    id: 'operations-portal',
    label: 'Operations Portal',
    filter: '@philpzo/operations-portal',
    rootScript: 'dev:ops',
    defaultPort: 3003,
    portEnvKey: null,
    healthPath: '/',
    readyPath: null,
    urlLabel: 'Operations Portal',
  },
];

function parseEnvFile(filePath) {
  const parsed = {};
  const lines = readFileSync(filePath, 'utf8').split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) {
      continue;
    }
    const idx = line.indexOf('=');
    if (idx <= 0) {
      continue;
    }
    const key = line.slice(0, idx).trim();
    let val = line.slice(idx + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    parsed[key] = val;
  }
  return parsed;
}

function whereExecutable(exeName) {
  try {
    const out = execFileSync('where.exe', [exeName], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    const first = out
      .split(/\r?\n/)
      .map((l) => l.trim())
      .find(Boolean);
    return first || null;
  } catch {
    return null;
  }
}

function resolvePnpmEntrypoint() {
  const pnpmCmd = whereExecutable('pnpm.cmd') || whereExecutable('pnpm');
  const candidates = [];
  if (pnpmCmd) {
    const cmdDir = dirname(pnpmCmd);
    candidates.push(resolve(cmdDir, 'node_modules', 'pnpm', 'bin', 'pnpm.cjs'));
    candidates.push(resolve(cmdDir, '..', 'node_modules', 'pnpm', 'bin', 'pnpm.cjs'));
  }
  if (process.env.APPDATA) {
    candidates.push(resolve(process.env.APPDATA, 'npm', 'node_modules', 'pnpm', 'bin', 'pnpm.cjs'));
  }
  if (process.env.PNPM_HOME) {
    candidates.push(resolve(process.env.PNPM_HOME, 'node_modules', 'pnpm', 'bin', 'pnpm.cjs'));
  }
  for (const candidate of candidates) {
    if (existsSync(candidate)) {
      return {
        bin: process.execPath,
        prefixArgs: [candidate],
        display: pnpmCmd || candidate,
      };
    }
  }
  if (pnpmCmd) {
    return {
      bin: 'cmd.exe',
      prefixArgs: ['/d', '/s', '/c', 'pnpm'],
      display: pnpmCmd,
    };
  }
  return null;
}

function detectComposeCommand() {
  const dockerExe = whereExecutable('docker.exe');
  if (dockerExe) {
    try {
      execFileSync(dockerExe, ['compose', 'version'], { stdio: 'ignore' });
      return { bin: dockerExe, baseArgs: ['compose'] };
    } catch {
      // Fall through to standalone docker-compose.exe check
    }
  }

  const composeExe =
    whereExecutable('docker-compose.exe') ??
    (existsSync('C:\\Program Files\\Docker\\Docker\\resources\\bin\\docker-compose.exe')
      ? 'C:\\Program Files\\Docker\\Docker\\resources\\bin\\docker-compose.exe'
      : null);

  if (composeExe) {
    try {
      execFileSync(composeExe, ['version'], { stdio: 'ignore' });
      return { bin: composeExe, baseArgs: [] };
    } catch {
      return null;
    }
  }
  return null;
}

function isPidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) {
    return false;
  }
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function getProcessCommandLineWindows(pid) {
  try {
    const ps = execFileSync(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        `(Get-CimInstance Win32_Process -Filter "ProcessId=${pid}").CommandLine`,
      ],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 4000 },
    );
    return ps.trim();
  } catch {
    return '';
  }
}

function killProcessTreeWindows(pid) {
  execFileSync('taskkill.exe', ['/F', '/T', '/PID', String(pid)], {
    stdio: 'ignore',
  });
}

async function isPortOpen(port, host = '127.0.0.1', timeoutMs = 1500) {
  return new Promise((resolvePromise) => {
    const socket = net.createConnection({ host, port, timeout: timeoutMs });
    socket.on('connect', () => {
      socket.destroy();
      resolvePromise(true);
    });
    socket.on('timeout', () => {
      socket.destroy();
      resolvePromise(false);
    });
    socket.on('error', () => {
      resolvePromise(false);
    });
  });
}

async function isPortInUseAnyLoopback(port) {
  const v4 = await isPortOpen(port, '127.0.0.1', 1000);
  if (v4) return true;
  const v6 = await isPortOpen(port, '::1', 1000);
  return v6;
}

async function probeRedisPing(host = '127.0.0.1', port = 6379) {
  return new Promise((resolvePromise) => {
    const socket = net.createConnection({ host, port, timeout: 3000 });
    let data = '';
    socket.on('connect', () => {
      socket.write('PING\r\n');
    });
    socket.on('data', (chunk) => {
      data += chunk.toString('utf8');
      socket.destroy();
      resolvePromise(data.includes('PONG'));
    });
    socket.on('timeout', () => {
      socket.destroy();
      resolvePromise(false);
    });
    socket.on('error', () => {
      resolvePromise(false);
    });
  });
}

async function probeHttpEndpoint(urlStr, timeoutMs = 3000) {
  return new Promise((resolvePromise) => {
    const client = urlStr.startsWith('https://') ? https : http;
    const req = client.get(urlStr, { timeout: timeoutMs }, (res) => {
      let body = '';
      res.on('data', (c) => {
        body += c.toString('utf8');
      });
      res.on('end', () => {
        resolvePromise({
          ok: res.statusCode !== undefined && res.statusCode < 500,
          status: res.statusCode,
          body,
        });
      });
    });
    req.on('timeout', () => {
      req.destroy();
      resolvePromise({ ok: false, error: 'timeout' });
    });
    req.on('error', (err) => {
      resolvePromise({ ok: false, error: err.code || err.message });
    });
  });
}

async function probePostgresQuery(databaseUrl) {
  try {
    const req = createRequire(import.meta.url);
    const { Pool } = req('pg');
    const pool = new Pool({ connectionString: databaseUrl, connectionTimeoutMillis: 4000 });
    try {
      await pool.query('SELECT 1');
      return { ok: true };
    } finally {
      await pool.end();
    }
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

function readLogTail(logPath, maxLines = 25) {
  if (!existsSync(logPath)) {
    return '(no log file written yet)';
  }
  const lines = readFileSync(logPath, 'utf8').split(/\r?\n/);
  return lines.slice(-maxLines).join('\n');
}

function resolveServicePort(app, envMap) {
  if (app.portEnvKey && envMap[app.portEnvKey]) {
    const n = Number(envMap[app.portEnvKey]);
    if (Number.isInteger(n) && n > 0) {
      return n;
    }
  }
  return app.defaultPort;
}

function stopTrackedProcesses(quietIfNone = false) {
  if (!existsSync(PIDS_FILE)) {
    if (!quietIfNone) {
      console.log(
        '[STOP] No launcher-managed processes found (logs\\dev-launcher\\pids.json does not exist).',
      );
      console.log('       Unrelated Node.js processes and Docker containers were left untouched.');
    }
    return 0;
  }

  let data;
  try {
    data = JSON.parse(readFileSync(PIDS_FILE, 'utf8'));
  } catch {
    console.error(
      '[STOP] Could not parse logs\\dev-launcher\\pids.json; leaving all processes untouched.',
    );
    return 1;
  }

  const services = Array.isArray(data?.services) ? data.services : [];
  let stoppedCount = 0;

  for (const svc of services) {
    const pid = svc.pid;
    if (!isPidAlive(pid)) {
      console.log(`[STOP] ${svc.label} (PID ${pid}) is already not running.`);
      continue;
    }

    const cmdLine = getProcessCommandLineWindows(pid);
    // Verify PID belongs to our launcher's cmd/pnpm/node process tree before terminating
    const looksOurs =
      cmdLine === '' ||
      cmdLine.toLowerCase().includes('pnpm') ||
      cmdLine.toLowerCase().includes('philpzo') ||
      cmdLine.toLowerCase().includes('cmd.exe');

    if (!looksOurs) {
      console.warn(
        `[STOP] Skipping PID ${pid} (${svc.label}): OS command line does not match launcher command.`,
      );
      continue;
    }

    try {
      killProcessTreeWindows(pid);
      console.log(`[STOP] Stopped ${svc.label} (PID ${pid}, port ${svc.port}).`);
      stoppedCount += 1;
    } catch (err) {
      console.error(
        `[STOP] Failed to stop ${svc.label} (PID ${pid}): ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  rmSync(PIDS_FILE, { force: true });
  console.log(`[STOP] Cleanup complete (${stoppedCount} process tree(s) terminated).`);
  console.log(
    '       Docker containers (PostgreSQL, Redis, SeaweedFS) and volumes were preserved.',
  );
  return 0;
}

async function startPlatform({
  autoBuild = false,
  autoMigrateSeed = false,
  allowAlreadyRunning = false,
} = {}) {
  console.log('======================================================================');
  console.log(' PHILPZO COMMERCE — Local Development Launcher');
  console.log(' Market: India-first (INR) | Local Dev Stack Only');
  console.log('======================================================================');

  // 1. Verify workspace & prerequisites without auto-installing dependencies
  if (!existsSync(ENV_FILE)) {
    console.error('\n[ERROR] Missing .env file in repository root.');
    console.error(
      'Action: Copy .env.example to .env, verify local settings, and re-run START.bat.',
    );
    return 1;
  }

  if (!existsSync(resolve(ROOT_DIR, 'node_modules'))) {
    console.error('\n[ERROR] Workspace dependencies (node_modules) are not installed.');
    console.error('Action: Run "pnpm install" manually once, then re-run START.bat.');
    return 1;
  }

  const pnpmRunner = resolvePnpmEntrypoint();
  if (!pnpmRunner) {
    console.error('\n[ERROR] pnpm was not found in PATH.');
    console.error('Action: Enable/install pnpm (e.g. "corepack enable" or "npm install -g pnpm").');
    return 1;
  }

  const compose = detectComposeCommand();
  if (!compose) {
    console.error('\n[ERROR] Docker / Docker Compose CLI is missing or inaccessible.');
    console.error('Action: Install Docker Desktop for Windows and ensure it is on PATH.');
    return 1;
  }

  // Load .env securely in memory (never log raw values/secrets)
  const fileEnv = parseEnvFile(ENV_FILE);
  const childEnv = { ...process.env, ...fileEnv };

  const requiredDistPaths = [
    resolve(ROOT_DIR, 'packages', 'contracts', 'dist', 'index.js'),
    resolve(ROOT_DIR, 'database', 'dist', 'src', 'index.js'),
  ];
  let missingDist = requiredDistPaths.filter((p) => !existsSync(p));
  if (missingDist.length > 0 && autoBuild) {
    console.log('\n[0/4] Building shared workspace packages and database package...');
    try {
      execFileSync(
        pnpmRunner.bin,
        [
          ...pnpmRunner.prefixArgs,
          '--filter',
          './packages/*',
          '--filter',
          '@philpzo/database',
          'build',
        ],
        { cwd: ROOT_DIR, stdio: 'inherit', env: childEnv },
      );
    } catch {
      console.error('\n[ERROR] Failed to build workspace packages.');
      return 1;
    }
    missingDist = requiredDistPaths.filter((p) => !existsSync(p));
  }
  if (missingDist.length > 0) {
    console.error('\n[ERROR] Built shared workspace packages (dist/) are missing.');
    console.error(
      'Action: Run "pnpm --filter \\"./packages/*\\" --filter @philpzo/database build" once, then re-run START.bat.',
    );
    return 1;
  }

  const requiredEnvKeys = [
    'DATABASE_URL',
    'JWT_ACCESS_SECRET',
    'JWT_REFRESH_SECRET',
    'MFA_ENCRYPTION_KEY',
  ];
  const missingKeys = requiredEnvKeys.filter((k) => !childEnv[k]);
  if (missingKeys.length > 0) {
    console.error(`\n[ERROR] Missing required keys in .env: ${missingKeys.join(', ')}`);
    console.error('Action: Compare .env against .env.example and populate missing keys.');
    return 1;
  }

  // 2. Duplicate launcher protection
  mkdirSync(LOG_DIR, { recursive: true });
  if (existsSync(PIDS_FILE)) {
    try {
      const existing = JSON.parse(readFileSync(PIDS_FILE, 'utf8'));
      const running = (existing?.services || []).filter((s) => isPidAlive(s.pid));
      if (running.length > 0) {
        if (allowAlreadyRunning) {
          console.log('\n[READY] PHILPZO Commerce preview servers are already running:');
          for (const s of running) {
            console.log(`  - ${s.label}: ${s.url} (PID ${s.pid})`);
          }
          return 0;
        }
        console.error('\n[ERROR] PHILPZO Commerce launcher processes are already running:');
        for (const s of running) {
          console.error(`  - ${s.label} (PID ${s.pid}, port ${s.port})`);
        }
        console.error(
          '\nAction: Run STOP.bat first if you want a clean restart, or open those URLs directly.',
        );
        return 1;
      }
      rmSync(PIDS_FILE, { force: true });
    } catch {
      rmSync(PIDS_FILE, { force: true });
    }
  }

  // 3. Check occupied ports before starting anything
  const appPlans = APPS.map((app) => ({
    ...app,
    port: resolveServicePort(app, childEnv),
  }));

  const occupied = [];
  for (const app of appPlans) {
    if (await isPortInUseAnyLoopback(app.port)) {
      occupied.push(`${app.label} (port ${app.port})`);
    }
  }
  if (occupied.length > 0) {
    console.error('\n[ERROR] Required local ports are already occupied:');
    for (const item of occupied) {
      console.error(`  - ${item}`);
    }
    console.error('\nAction: Close the conflicting servers or run STOP.bat, then retry START.bat.');
    return 1;
  }

  // 4. Verify Docker Desktop daemon is running & start required infra cleanly
  console.log('\n[1/4] Checking Docker Desktop engine...');
  try {
    execFileSync(compose.bin, [...compose.baseArgs, '-f', COMPOSE_FILE, 'ps'], {
      cwd: ROOT_DIR,
      stdio: ['ignore', 'ignore', 'pipe'],
      encoding: 'utf8',
    });
  } catch (err) {
    console.error('\n[ERROR] Docker Desktop engine is not running or cannot be reached.');
    console.error(
      `Details: ${err instanceof Error ? err.message.split(/\r?\n/)[0] : 'Engine check failed'}`,
    );
    console.error(
      'Action: Open Docker Desktop, wait until Engine says Running, then run START.bat.',
    );
    return 1;
  }

  console.log('[2/4] Starting PostgreSQL, Redis, and SeaweedFS S3 (non-destructive)...');
  try {
    execFileSync(
      compose.bin,
      [...compose.baseArgs, '-f', COMPOSE_FILE, 'up', '-d', '--wait', ...INFRA_SERVICES],
      { cwd: ROOT_DIR, stdio: 'inherit' },
    );
  } catch {
    console.error('\n[ERROR] Failed to start or wait for Docker infrastructure services.');
    console.error('Action: Inspect Docker Desktop logs and "infra\\docker\\docker-compose.yml".');
    return 1;
  }

  // 5. Host-level connectivity checks for DB, Redis, and SeaweedFS S3
  const pgCheck = await probePostgresQuery(childEnv.DATABASE_URL);
  if (!pgCheck.ok) {
    console.error('\n[ERROR] Database connection failure (PostgreSQL on host port check failed).');
    console.error(`Reason: ${pgCheck.error}`);
    console.error(
      'Action: Verify Docker Desktop port forwarding on localhost:5432 and PostgreSQL credentials in .env.',
    );
    return 1;
  }

  const redisHost = childEnv.REDIS_HOST || '127.0.0.1';
  const redisPort = Number(childEnv.REDIS_PORT || 6379);
  const redisOk = await probeRedisPing(redisHost, redisPort);
  if (!redisOk) {
    console.error(`\n[ERROR] Redis unavailable at ${redisHost}:${redisPort}.`);
    return 1;
  }

  const s3Endpoint = childEnv.S3_ENDPOINT || 'http://localhost:9000';
  const s3Probe = await probeHttpEndpoint(s3Endpoint, 4000);
  if (!s3Probe.ok) {
    console.error(`\n[ERROR] Object storage (SeaweedFS S3) unavailable at ${s3Endpoint}.`);
    console.error(`Reason: ${s3Probe.error ?? `HTTP ${s3Probe.status}`}`);
    console.error(
      'Action: Ensure container philpzo-s3 is healthy and host port 9000 is reachable.',
    );
    return 1;
  }
  console.log('      PostgreSQL, Redis, and SeaweedFS S3 verified reachable.');

  if (autoMigrateSeed) {
    console.log('      Ensuring idempotent SQL migrations and demo seed are applied...');
    try {
      execFileSync(pnpmRunner.bin, [...pnpmRunner.prefixArgs, 'run', 'db:migrate'], {
        cwd: ROOT_DIR,
        stdio: 'inherit',
        env: childEnv,
      });
      execFileSync(pnpmRunner.bin, [...pnpmRunner.prefixArgs, 'run', 'db:seed'], {
        cwd: ROOT_DIR,
        stdio: 'inherit',
        env: childEnv,
      });
    } catch {
      console.error('\n[ERROR] Failed to apply database migrations or demo seed.');
      return 1;
    }
  }

  // 6. Start NestJS API + Next.js portals sequentially with readiness checks and rollback on failure
  const startedServices = [];

  const rollbackStarted = () => {
    if (startedServices.length === 0) return;
    console.error('\n[ROLLBACK] Stopping launcher-started applications after startup failure...');
    for (const svc of startedServices) {
      if (isPidAlive(svc.pid)) {
        try {
          killProcessTreeWindows(svc.pid);
          console.error(`  - Stopped ${svc.label} (PID ${svc.pid})`);
        } catch {
          // ignore
        }
      }
    }
    rmSync(PIDS_FILE, { force: true });
  };

  console.log('\n[3/4] Starting PHILPZO Commerce applications (logs in logs\\dev-launcher\\)...');

  for (const app of appPlans) {
    const logPath = resolve(LOG_DIR, `${app.id}.log`);
    writeFileSync(logPath, `=== ${app.label} started at ${new Date().toISOString()} ===\n`, 'utf8');
    const logFd = openSync(logPath, 'a');

    const child = spawn(pnpmRunner.bin, [...pnpmRunner.prefixArgs, 'run', app.rootScript], {
      cwd: ROOT_DIR,
      env: childEnv,
      detached: true,
      windowsHide: true,
      stdio: ['ignore', logFd, logFd],
    });
    closeSync(logFd);

    if (!child.pid) {
      rollbackStarted();
      console.error(`\n[ERROR] Failed to spawn ${app.label}.`);
      return 1;
    }

    child.unref();
    const record = {
      id: app.id,
      label: app.label,
      rootScript: app.rootScript,
      port: app.port,
      url: `http://localhost:${app.port}`,
      pid: child.pid,
      logPath,
    };
    startedServices.push(record);
    console.log(`  -> Started ${app.label} on port ${app.port} (PID ${child.pid})...`);

    // Poll for service health/readiness
    const maxWaitMs = app.id === 'api' ? 90000 : 75000;
    const startMs = Date.now();
    let ready = false;
    let lastError = 'timeout waiting for HTTP response';

    while (Date.now() - startMs < maxWaitMs) {
      if (!isPidAlive(record.pid)) {
        lastError = `${app.label} process exited prematurely`;
        break;
      }

      const healthRes = await probeHttpEndpoint(
        `http://127.0.0.1:${app.port}${app.healthPath}`,
        2500,
      );
      if (healthRes.ok) {
        if (app.readyPath) {
          const readyRes = await probeHttpEndpoint(
            `http://127.0.0.1:${app.port}${app.readyPath}`,
            2500,
          );
          if (readyRes.ok) {
            ready = true;
            break;
          }
          lastError = readyRes.error || `HTTP ${readyRes.status} on ${app.readyPath}`;
        } else {
          ready = true;
          break;
        }
      } else {
        lastError = healthRes.error || `HTTP ${healthRes.status}`;
      }

      await new Promise((r) => setTimeout(r, 1500));
    }

    if (!ready) {
      console.error(`\n[ERROR] ${app.label} failed to become ready (${lastError}).`);
      console.error(`--- Last log lines from ${logPath} ---`);
      console.error(readLogTail(logPath, 25));
      console.error('--------------------------------------');
      rollbackStarted();
      return 1;
    }

    console.log(`     [READY] ${app.label} responding on port ${app.port}.`);
  }

  writeFileSync(
    PIDS_FILE,
    JSON.stringify(
      {
        startedAt: new Date().toISOString(),
        rootDir: ROOT_DIR,
        services: startedServices,
      },
      null,
      2,
    ),
    'utf8',
  );

  const apiPort = appPlans.find((a) => a.id === 'api')?.port ?? 4000;

  console.log('\n[4/4] All PHILPZO Commerce local services are UP and ready:');
  console.log('----------------------------------------------------------------------');
  console.log(`  API Health:           http://localhost:${apiPort}/api/v1/health`);
  console.log(`  API Readiness:        http://localhost:${apiPort}/api/v1/ready`);
  console.log(`  Customer Storefront:  http://localhost:3000`);
  console.log(`  Vendor Portal:        http://localhost:3001`);
  console.log(`  Admin Console:        http://localhost:3002`);
  console.log(`  Operations Portal:    http://localhost:3003`);
  console.log('----------------------------------------------------------------------');
  console.log('  Logs directory:       logs\\dev-launcher\\');
  console.log('  PID tracking file:    logs\\dev-launcher\\pids.json');
  console.log('  To stop launched servers safely: double-click STOP.bat');
  console.log('----------------------------------------------------------------------');

  return 0;
}

const command = process.argv[2] || 'start';
if (command === 'stop') {
  process.exit(stopTrackedProcesses(false));
} else if (command === 'start' || command === 'preview') {
  const isPreview = command === 'preview';
  startPlatform({
    autoBuild: isPreview,
    autoMigrateSeed: isPreview,
    allowAlreadyRunning: isPreview,
  })
    .then((code) => process.exit(code))
    .catch((err) => {
      console.error(
        '\n[ERROR] Unexpected launcher failure:',
        err instanceof Error ? err.message : String(err),
      );
      process.exit(1);
    });
} else {
  console.error(`Unknown launcher command "${command}". Expected "start", "preview", or "stop".`);
  process.exit(1);
}
