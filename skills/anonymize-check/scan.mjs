import { spawn, execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { readdir, readFile, realpath, stat } from 'node:fs/promises';
import { isIP } from 'node:net';
import { join, posix } from 'node:path';
import { createInterface } from 'node:readline';

const signatures = [
  ['windows-path', /[a-z]:[\\/]+users[\\/]+[^\\/\s"']+/iu],
  ['api-key', /\bsk-[A-Za-z0-9_-]{16,}/u],
  ['github-token', /\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})/u],
  ['telegram-token', /(?<!\d)\d{6,12}:[\w-]{30,}/u],
  ['aws-key', /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/u],
  ['private-key', /-----BEGIN (?:[A-Z0-9 ]+ )?PRIVATE KEY(?: BLOCK)?-----/u],
  ['jwt', /\beyJ[\w-]{5,}\.[\w-]{2,}\.[\w-]{4,}/u],
];

// Исключается только часть URL перед хостом. Почта в пути или параметрах проверяется.
const urlUserInfo = /\b[a-z][a-z\d+.-]*:\/\/([^/?#@\s"'<>]+)@/giu;

function hasEmail(line) {
  const pattern = /[\p{L}\d._%+'-]@((?:[\p{L}\d-]+\.)+[\p{L}]{2,})/giu;
  for (const [, host] of line.matchAll(pattern)) {
    if (host.toLowerCase() === 'users.noreply.github.com') continue;
    if (!/^(?:[\p{L}\d-]+\.)*example\.[\p{L}]{2,}$/iu.test(host)) return true;
  }
  return false;
}

function hasPhone(line) {
  // Соседние адреса, версии и даты не должны склеиваться в один номер.
  const text = line
    .replace(/(?<!\d)(?:\d{1,3}\.){3}\d{1,3}(?!\d)/gu, '|')
    .replace(/\b\d{4}-\d\d-\d\d(?:[T ]\d\d:\d\d(?::\d\d)?)?\b/gu, '|');
  const pattern = /(?<![\p{L}\d_+])(?:\+\d|8)(?:[ \t\u00a0\u202f()-]{0,3}\d){9,14}(?![\p{L}\d_])/gu;
  for (const [number] of text.matchAll(pattern)) {
    if (/^\+7\d{10}$/u.test(number)) return true;
    // У координат SVG подряд идут группы из одной цифры, разделённые пробелами.
    if (/[\s()-]/u.test(number) && /\d{2}/u.test(number) && !/\d(?:[ -]\d){5}(?!\d)/u.test(number)) return true;
  }
  return false;
}

function publicIPv4(ip) {
  const [a, b, c] = ip.split('.').map(Number);
  return !(a === 10 || a === 127 || ip === '0.0.0.0' ||
    (a === 172 && b >= 16 && b <= 31) || (a === 169 && b === 254) ||
    (a === 192 && b === 168) || (a === 192 && b === 0 && c === 2) ||
    (a === 198 && b === 51 && c === 100) || (a === 203 && b === 0 && c === 113));
}

function hasPublicIP(line) {
  // Версия браузера в User-Agent имеет тот же вид, что и IPv4.
  for (const [ip] of line.matchAll(/(?<!Chrome\/|[\d.])(?:\d{1,3}\.){3}\d{1,3}(?!\d|\.\d)/giu)) {
    if (isIP(ip) === 4 && publicIPv4(ip)) return true;
  }
  // В записи ::ffff: с точками IPv4 уже проверен выше.
  const text = line.replace(/::ffff:(?:\d{1,3}\.){3}\d{1,3}/giu, '|');
  // Граница по целому слову исключает обрыв имени SQL-типа, например ::date.
  for (const [candidate] of text.matchAll(/(?<![\p{L}\p{N}_:])[a-f\d:]{2,39}(?![\p{L}\p{N}_:])/giu)) {
    if (!candidate.includes(':') || candidate === '::' || isIP(candidate) !== 6) continue;
    const ip = new URL('http://[' + candidate + ']').hostname.slice(1, -1);
    if (ip === '::' || ip === '::1' || /^(?:f[cd]|fe[89ab]|2001:db8:|3fff:(?::|[\da-f]{1,3}:))/u.test(ip)) continue;
    if (ip.startsWith('::ffff:')) {
      const octets = ip.slice(7).split(':').flatMap(part => {
        const n = parseInt(part, 16);
        return [n >> 8, n & 255];
      });
      if (!publicIPv4(octets.join('.'))) continue;
    }
    return true;
  }
  return false;
}

function classify(line, words) {
  const types = [];
  if (words.length) {
    const lower = line.normalize('NFC').toLowerCase();
    if (words.some(word => lower.includes(word))) types.push('forbidden-word');
  }
  if (line.includes('@')) {
    let password = false;
    const text = line.replace(urlUserInfo, (_, userInfo) => {
      if (/:./u.test(userInfo)) password = true;
      return ' ';
    });
    if (password) types.push('credentials-in-url');
    if (hasEmail(text)) types.push('email');
  }
  if (/\d/u.test(line) && hasPhone(line)) types.push('phone');
  if (/[.:]/u.test(line) && hasPublicIP(line)) types.push('ip');
  for (const [type, pattern] of signatures) {
    if (pattern.test(line)) types.push(type);
  }
  return types;
}

async function options([path, ...args]) {
  if (!path || path.startsWith('-')) throw new Error('usage');
  const root = await realpath(path);
  if (!(await stat(root)).isDirectory()) throw new Error('directory');
  const entries = [];
  let excludeFixtures = false;
  while (args.length) {
    const arg = args.shift();
    if (arg === '--exclude-fixtures') excludeFixtures = true;
    else if (arg === '--words-file') {
      const file = await readFile(args.shift(), 'utf8');
      entries.push(...file.split(/\r?\n/u));
    } else if (arg === '--word') {
      if (!args[0]?.trim()) throw new Error('word');
      entries.push(args.shift());
    } else if (arg.startsWith('-')) throw new Error('option');
    else entries.push(arg);
  }
  const words = entries.map(s => s.trim().normalize('NFC').toLowerCase()).filter(Boolean);
  return { root, words: [...new Set(words)], excludeFixtures };
}

const fixtures = 'skills/anonymize-check/fixtures/';
const isEnv = file => /^\.env(?:\..*)?$/iu.test(posix.basename(file));

function reporter({ words, excludeFixtures }) {
  let count = 0;
  function report(file, line, type) {
    // Значения, сообщения коммитов и данные авторов в отчёт не попадают.
    console.log('%s:%d: %s', file, line, type);
    count++;
  }

  function text(source, number, line) {
    for (const type of classify(line, words)) report(source, number, type);
  }

  function open(file, prefix = '') {
    if (excludeFixtures && file.startsWith(fixtures)) return null;
    const types = classify(file, words);
    const safeName = types.length ? '[скрытое имя файла]' : file.replace(/\p{Cc}/gu, '?');
    const source = prefix + safeName;
    for (const type of types) report(source, 1, 'filename/' + type);
    if (isEnv(file)) report(source, 1, 'env-file');
    return source;
  }
  return { open, text, count: () => count };
}

function scanBuffer(data, source, output) {
  const bom = data.length >= 2 ? data.readUInt16BE() : 0;
  let text;
  if (bom === 0xfffe || bom === 0xfeff) {
    text = new TextDecoder(bom === 0xfffe ? 'utf-16le' : 'utf-16be').decode(data);
  } else {
    if (data.includes(0)) return;
    text = data.toString('utf8');
  }
  text.split(/\r\n?|\n/u).forEach((line, i) => output.text(source, i + 1, line));
}

async function scanFiles(root, output, folder = '') {
  for (const entry of await readdir(join(root, folder), { withFileTypes: true })) {
    if (entry.name === '.git') continue;
    const file = folder ? folder + '/' + entry.name : entry.name;
    if (entry.isDirectory()) {
      await scanFiles(root, output, file);
      continue;
    }
    const source = output.open(file);
    if (!source || !entry.isFile()) continue; // Не переходить по ссылкам за пределы каталога.
    scanBuffer(await readFile(join(root, file)), source, output);
  }
}

// При --no-prefix --no-renames заголовок повторяет один путь дважды.
// Деление пополам сохраняет пробелы, в том числе подстроку " b/" в имени.
function diffPath(header) {
  const names = header.slice('diff --git '.length);
  const name = names.slice(0, Math.floor(names.length / 2));
  if (names !== name + ' ' + name) throw new Error('diff path');
  if (!name.startsWith('"')) return name;
  return JSON.parse(name.replace(/\\([0-7]{3})/gu, (_, oct) =>
    '\\u' + parseInt(oct, 8).toString(16).padStart(4, '0')));
}

async function scanHistory(root, output) {
  // Читается поток патчей, а не весь журнал в одном буфере.
  const env = { ...process.env, LC_ALL: 'C', GIT_NO_REPLACE_OBJECTS: '1', GIT_NO_LAZY_FETCH: '1' };
  for (const name of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_COMMON_DIR', 'GIT_INDEX_FILE']) delete env[name];
  const config = { cwd: root, env, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] };
  const git = (...args) => execFileSync('git', args, { ...config, encoding: 'utf8' }).trim();
  if (git('rev-parse', '--is-shallow-repository') !== 'false') throw new Error('shallow');
  if (await realpath(git('rev-parse', '--show-toplevel')) !== root) throw new Error('root');
  if (git('ls-files', '--unmerged')) throw new Error('unmerged');

  await scanRefs(config, output);
  await scanPatches(config, output, true);
  await scanPatches(config, output, false);
}

async function* gitLines(config, args) {
  const child = spawn('git', args, config);
  const finished = once(child, 'close');
  try {
    yield* createInterface({ input: child.stdout, crlfDelay: Infinity });
    if ((await finished)[0] !== 0) throw new Error('git failed');
  } finally {
    if (child.exitCode === null) child.kill();
  }
}

async function scanRefs(config, output) {
  // У ссылки может быть чувствительное имя. В отчёте остаётся только её номер.
  const format = '%00%(refname)%00%(if:equals=tag)%(objecttype)%(then)' +
    '%(taggername) %(taggeremail)%0a%(contents)%(end)';
  const args = ['for-each-ref', '--sort=refname', '--format=' + format,
    'refs/heads', 'refs/remotes', 'refs/tags'];
  let prefix, index = 0, messageLine = 0;
  for await (const line of gitLines(config, args)) {
    if (line.startsWith('\0')) {
      const [, ref, tagger] = line.split('\0');
      const kind = ref.startsWith('refs/tags/') ? 'tag' : 'branch';
      prefix = 'git:' + kind + '-' + (++index) + ':';
      output.text(prefix + 'name', 1, ref.replace(/^refs\/(heads|remotes|tags)\//u, ''));
      if (tagger) output.text(prefix + 'tagger', 1, tagger);
      messageLine = 0;
    } else {
      output.text(prefix + 'message', ++messageLine, line);
    }
  }
}

async function scanPatches(config, output, staged) {
  // После git add файл на диске может отличаться от подготовленного к коммиту.
  const command = staged ? ['diff', '--cached'] : [
    'log', '--all', '-p', '--root', '--diff-merges=first-parent', '--no-notes',
    '--format=%x00%H%x00%an%x00%ae%x00%cn%x00%ce%x00%n%B%n%x00',
  ];
  const args = [
    '-c', 'core.quotePath=false', '-c', 'log.showSignature=false', ...command,
    '--no-renames', '--no-prefix', '--no-color', '--no-ext-diff', '--no-textconv',
    '--unified=0', '--',
  ];
  let prefix = 'index:', revision = '', source, file, deleted, messageLine = 0, lineNumber = 0;
  for await (const line of gitLines(config, args)) {
    if (!staged && line === '\0') {
      messageLine = 0;
    } else if (!staged && line.startsWith('\0')) {
      const [, hash, author, email, committer, contact] = line.split('\0');
      revision = hash;
      prefix = 'git:' + hash.slice(0, 12) + ':';
      output.text(prefix + 'author', 1, author + ' <' + email + '>');
      output.text(prefix + 'committer', 1, committer + ' <' + contact + '>');
      messageLine = 1;
      source = null;
    } else if (messageLine) {
      output.text(prefix + 'message', messageLine++, line);
    } else if (line.startsWith('diff --git ')) {
      file = diffPath(line);
      source = output.open(file, prefix);
      deleted = false;
      lineNumber = 0;
    } else if (line.startsWith('deleted file mode ')) {
      deleted = true;
    } else if (source && !deleted && line.startsWith('Binary files ')) {
      // Git не показывает патч для UTF-16 и файлов с атрибутом -diff.
      const data = execFileSync('git', ['cat-file', 'blob', revision + ':' + file],
        { ...config, maxBuffer: 128 * 1024 * 1024 });
      scanBuffer(data, source, output);
    } else if (line.startsWith('@@ ')) {
      lineNumber = Number(line.match(/ \+(\d+)/u)[1]);
    } else if (source && lineNumber && line.startsWith('+')) {
      // Каждая удалённая строка уже была добавлена в одном из предков.
      output.text(source, lineNumber++, line.slice(1));
    } else if (lineNumber && line.startsWith(' ')) {
      lineNumber++;
    }
  }
}

async function main() {
  const opts = await options(process.argv.slice(2));
  const output = reporter(opts);
  await scanFiles(opts.root, output);
  const git = (await readdir(opts.root)).includes('.git');
  if (git) await scanHistory(opts.root, output);
  else console.error('Нет .git: проверены только файлы, история и авторы не проверены.');
  console.error('Находок: %d. История Git: %s.', output.count(), git ? 'проверена' : 'нет');
  return output.count() ? 1 : 0;
}

try {
  process.exitCode = await main();
} catch (error) {
  const reason = error.message === 'shallow' ? 'Нужна полная история Git, не shallow clone.' :
    error.message === 'unmerged' ? 'В индексе Git есть неразрешённые конфликты.' :
    'Нужно проверить путь, аргументы, доступ к файлам и Git.';
  console.error('Проверка не завершена. ' + reason);
  console.error('node scan.mjs <каталог> [--words-file <файл>] [--word <слово>] [слова...] [--exclude-fixtures]');
  process.exitCode = 2;
}
