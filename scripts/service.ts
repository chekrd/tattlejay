import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { DATA_DIR, ROOT } from '../server/config.ts';

const LABEL = 'dev.tattlejay';
const PLIST = join(homedir(), 'Library', 'LaunchAgents', `${LABEL}.plist`);
const DOMAIN = `gui/${process.getuid!()}`;
const TARGET = `${DOMAIN}/${LABEL}`;
const LOG = join(DATA_DIR, 'server.log');

const escape = (text: string) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

// launchd starts jobs with a bare PATH, where neither the claude CLI nor what it runs is found.
const plist = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>${LABEL}</string>
  <key>ProgramArguments</key>
  <array>
    <string>${escape(process.execPath)}</string>
    <string>${escape(join(ROOT, 'server', 'main.ts'))}</string>
  </array>
  <key>WorkingDirectory</key><string>${escape(ROOT)}</string>
  <key>EnvironmentVariables</key>
  <dict><key>PATH</key><string>${escape(process.env.PATH ?? '')}</string></dict>
  <key>RunAtLoad</key><false/>
  <key>StandardOutPath</key><string>${escape(LOG)}</string>
  <key>StandardErrorPath</key><string>${escape(LOG)}</string>
</dict>
</plist>
`;

const launchctl = (...args: string[]) => execFileSync('/bin/launchctl', args, { stdio: 'inherit' });

function uninstall() {
  try {
    launchctl('bootout', TARGET);
  } catch {
    // not loaded
  }
  rmSync(PLIST, { force: true });
}

function pid() {
  try {
    const state = execFileSync('/bin/launchctl', ['print', TARGET], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    return /^\s*pid = (\d+)/m.exec(state)?.[1] ?? null;
  } catch {
    return undefined;
  }
}

switch (process.argv[2]) {
  case 'install':
    uninstall();
    mkdirSync(DATA_DIR, { recursive: true });
    writeFileSync(PLIST, plist);
    launchctl('bootstrap', DOMAIN, PLIST);
    console.log(`installed ${PLIST}, not started\nnode: ${process.execPath}\nlog: ${LOG}`);
    break;
  case 'uninstall':
    uninstall();
    console.log('uninstalled');
    break;
  case 'start':
    launchctl('kickstart', TARGET);
    break;
  case 'stop':
    launchctl('kill', 'TERM', TARGET);
    break;
  case 'restart':
    launchctl('kickstart', '-k', TARGET);
    break;
  case 'status': {
    const running = pid();
    console.log(running === undefined ? 'not installed' : running ? `running, pid ${running}` : 'stopped');
    break;
  }
  default:
    console.error('usage: service.ts install | uninstall | start | stop | restart | status');
    process.exit(1);
}
