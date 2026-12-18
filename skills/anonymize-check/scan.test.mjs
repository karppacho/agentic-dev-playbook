import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { casts, clean, email, marker, noReply, nonPhones, samples, urlWithPassword } from './fixtures/synthetic.mjs';

const script = fileURLToPath(new URL('./scan.mjs', import.meta.url));

function fixture(t) {
  const temp = mkdtempSync(join(tmpdir(), 'anonymize-'));
  t.after(() => rmSync(temp, { recursive: true, force: true }));
  const root = join(temp, 'учебный репозиторий');
  mkdirSync(root);
  const env = {
    ...process.env, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: join(temp, 'no-config'),
    GIT_AUTHOR_NAME: 'Fixture', GIT_AUTHOR_EMAIL: 'qa@example.org',
    GIT_COMMITTER_NAME: 'Fixture', GIT_COMMITTER_EMAIL: 'qa@example.org',
  };
  for (const key of ['GIT_DIR', 'GIT_COMMON_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE']) delete env[key];
  const options = { cwd: root, env, windowsHide: true, encoding: 'utf8' };
  const git = (...args) => execFileSync('git', args, options);
  const write = (file, value) => {
    const path = join(root, file);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, value);
  };
  function scan(status, ...args) {
    const result = spawnSync(process.execPath, [script, root, ...args], options);
    assert.equal(result.status, status, result.stdout + result.stderr);
    return result;
  }
  function commit(message = 'fixture') {
    git('add', '-A');
    git('commit', '-qm', message);
  }
  return { root, temp, env, write, git, scan, commit };
}

for (const [i, [type, value]] of samples.entries()) {
  test(type + ' / ' + (i + 1), t => {
    const { write, scan } = fixture(t);
    write('docs/note.md', 'intro\r\n' + value + '\r\n');
    const { stdout, stderr } = scan(1);
    assert.ok(stdout.includes('docs/note.md:2: ' + type), stdout);
    assert.ok(!(stdout + stderr).includes(value), 'Нельзя печатать найденное значение');
  });
}

test('числа без оформления, метки времени и константы не считаются телефонами', t => {
  const { write, scan } = fixture(t);
  write('export.txt', nonPhones.join('\n'));
  scan(0);
});

test('приведение типов PostgreSQL не считается IPv6, соседний адрес виден', t => {
  const { write, scan } = fixture(t);
  write('query.sql', casts.join('\n'));
  scan(0);
  const ip = samples.find(([type, value]) => type === 'ip' && value.startsWith('2001:'))[1];
  write('query.sql', casts[0] + ' -- [' + ip + ']');
  assert.match(scan(1).stdout, /^query\.sql:1: ip$/m);
});

test('пароль в URL отмечается отдельно от почты, адрес в параметре остаётся видимым', t => {
  const { write, scan } = fixture(t);
  const shortHost = urlWithPassword.replace('files.example.invalid', 'host');
  write('links.md', [urlWithPassword, urlWithPassword + '?to=' + email, shortHost].join('\n'));
  const { stdout, stderr } = scan(1);
  assert.match(stdout, /^links\.md:1: credentials-in-url$/m);
  assert.doesNotMatch(stdout, /:1: email/);
  assert.match(stdout, /^links\.md:2: email$/m);
  assert.match(stdout, /^links\.md:3: credentials-in-url$/m);
  assert.doesNotMatch(stdout, /:3: email/);
  assert.ok(!(stdout + stderr).includes('user:pass'));
});

test('исключение GitHub noreply действует для текста, автора и коммитера только на точном домене', t => {
  const { git, env, write, commit, scan } = fixture(t);
  git('init', '-q', '-b', 'main');
  env.GIT_AUTHOR_EMAIL = env.GIT_COMMITTER_EMAIL = noReply;
  write('authors.txt', noReply.toUpperCase());
  commit();
  scan(0);
  write('authors.txt', noReply + '.invalid\n' + noReply + ' ' + email);
  const { stdout } = scan(1);
  assert.match(stdout, /^authors\.txt:1: email$/m);
  assert.match(stdout, /^authors\.txt:2: email$/m);
  assert.doesNotMatch(stdout, /git:/);
});

test('чистые файлы и история: документационные и локальные адреса допустимы', t => {
  const { write, git, commit, scan } = fixture(t);
  git('init', '-q', '-b', 'main');
  write('demo.md', clean);
  commit();
  const result = scan(0);
  assert.equal(result.stdout, '');
  assert.match(result.stderr, /История Git: проверена/);
});

test('без Git явно указана неполная область проверки', t => {
  const { scan } = fixture(t);
  assert.match(scan(0).stderr, /только файлы/);
});

test('UTF-16 и атрибут -diff не скрывают удалённый текст от проверки истории', t => {
  const { write, git, scan, commit } = fixture(t);
  git('init', '-q', '-b', 'main');
  write('.gitattributes', '*.opaque -diff\n');
  write('export.txt', Buffer.from('\ufeffзаголовок\r\n' + email, 'utf16le'));
  write('note.opaque', email);
  commit();
  assert.match(scan(1).stdout, /^export\.txt:2: email/m);
  git('rm', '-q', 'export.txt', 'note.opaque');
  commit();
  const { stdout } = scan(1);
  assert.match(stdout, /git:[a-f0-9]+:export\.txt:2: email/);
  assert.match(stdout, /git:[a-f0-9]+:note\.opaque:1: email/);
  assert.doesNotMatch(stdout, /^export\.txt/m);
});

test('сканер не считает неполный клон проверенной историей', t => {
  const { git, write, commit, scan } = fixture(t);
  git('init', '-q', '-b', 'main');
  write('file.md', 'intro');
  commit();
  write('.git/shallow', git('rev-parse', 'HEAD'));
  assert.match(scan(2).stderr, /полная история/);
});

test('словарь из файла и аргументов: регистр, фраза, буквальный поиск, имена файлов', t => {
  const { write, scan, temp } = fixture(t);
  const dictionary = join(temp, 'deny.txt');
  writeFileSync(dictionary, '\uFEFF' + marker + '\r\n\r\n');
  write('note.md', [marker.toUpperCase(), 'Служебное слово', 'a+b', 'aaab'].join('\n'));
  write(marker + '.md', '');
  const { stdout } = scan(1, '--words-file', dictionary, 'служебное слово', '--word', 'a+b');
  for (const index of [1, 2, 3]) assert.ok(stdout.includes('note.md:' + index + ': forbidden-word'));
  assert.doesNotMatch(stdout, /note\.md:4:/);
  assert.match(stdout, /filename\/forbidden-word/);
  assert.ok(!stdout.includes(marker));
});

test('пустой .env в истории и игнорируемый локальный .env тоже считаются находками', t => {
  const { git, write, commit, scan } = fixture(t);
  git('init', '-q', '-b', 'main');
  write('config/.env', '');
  commit();
  git('rm', '-q', 'config/.env');
  write('.gitignore', '.env.local\n');
  commit();
  write('.env.local', '');
  const { stdout } = scan(1);
  assert.match(stdout, /git:[a-f0-9]+:config\/\.env:1: env-file/);
  assert.match(stdout, /^\.env\.local:1: env-file/m);
});

test('история всех веток: удалённая строка, автор, коммитер и сообщение', t => {
  const { git, env, write, commit, scan } = fixture(t);
  git('init', '-q', '-b', 'main');
  const file = 'данные с пробелами.md';
  write(file, 'a\nb\nc\n');
  commit();
  git('switch', '-qc', 'side');
  env.GIT_AUTHOR_NAME = marker;
  env.GIT_AUTHOR_EMAIL = email;
  env.GIT_COMMITTER_EMAIL = email;
  write(file, 'a\nb\nc\n++ ' + email + '\n');
  commit('intro\n\n' + marker);
  git('rm', '-q', file);
  commit('removed');
  git('switch', '-q', 'main');
  const { stdout, stderr } = scan(1, marker);
  assert.match(stdout, /git:[a-f0-9]+:данные с пробелами\.md:4: email/);
  assert.match(stdout, /:author:1: forbidden-word/);
  assert.match(stdout, /:author:1: email/);
  assert.match(stdout, /:committer:1: email/);
  assert.match(stdout, /:message:3: forbidden-word/);
  assert.ok(!(stdout + stderr).includes(email));
  assert.ok(!stdout.includes(marker));
});

test('индекс до первого коммита проверяется отдельно от файлов на диске', t => {
  const { root, git, write, scan } = fixture(t);
  git('init', '-q', '-b', 'main');
  write('draft.md', 'intro\n' + email + '\n');
  write('export.txt', Buffer.from('\ufeff' + email, 'utf16le'));
  write('cfg/.env.local', '');
  git('add', '-A');
  write('draft.md', 'intro\n');
  write('export.txt', 'ok');
  rmSync(join(root, 'cfg/.env.local'));
  const { stdout } = scan(1);
  assert.match(stdout, /^index:draft\.md:2: email/m);
  assert.match(stdout, /^index:export\.txt:1: email/m);
  assert.match(stdout, /^index:cfg\/\.env\.local:1: env-file/m);
  assert.ok(!stdout.includes(email));
});

test('имена веток и тегов, почта автора и текст аннотированного тега скрыты', t => {
  const { git, env, write, commit, scan } = fixture(t);
  git('init', '-q', '-b', 'main');
  write('public.md', 'ok');
  commit();
  git('branch', 'feature/' + marker);
  git('tag', 'release-' + marker);
  env.GIT_COMMITTER_EMAIL = email;
  git('tag', '-a', 'annotated', '-m', 'release\n\n' + marker);
  const { stdout, stderr } = scan(1, marker);
  assert.match(stdout, /git:branch-\d+:name:1: forbidden-word/);
  assert.match(stdout, /git:tag-\d+:name:1: forbidden-word/);
  assert.match(stdout, /git:tag-\d+:tagger:1: email/);
  assert.match(stdout, /git:tag-\d+:message:3: forbidden-word/);
  assert.ok(!(stdout + stderr).includes(marker));
  assert.ok(!(stdout + stderr).includes(email));
});

test('конфликт в индексе останавливает проверку до разрешения', t => {
  const { git, write, commit, scan } = fixture(t);
  git('init', '-q', '-b', 'main');
  write('demo.md', 'original\n');
  commit();
  git('switch', '-qc', 'side');
  write('demo.md', 'side\n');
  commit();
  git('switch', '-q', 'main');
  write('demo.md', 'main\n');
  commit();
  assert.throws(() => git('merge', 'side'));
  assert.match(scan(2).stderr, /конфликт/);
  write('demo.md', 'resolved\n');
  git('add', 'demo.md');
  scan(0);
});

test('исключение фикстур узкое, явное и работает в истории и рабочей копии', t => {
  const { git, write, commit, scan } = fixture(t);
  git('init', '-q', '-b', 'main');
  write('skills/anonymize-check/fixtures/demo.txt', email);
  commit();
  assert.match(scan(1).stdout, /git:[a-f0-9]+:skills\/anonymize-check\/fixtures\/demo.txt:1: email/);
  scan(0, '--exclude-fixtures');
  write('other/fixtures/demo.txt', email);
  assert.match(scan(1, '--exclude-fixtures').stdout, /other\/fixtures\/demo.txt:1: email/);
});

test('ошибка Git или словаря не считается успешной проверкой', t => {
  const { write, scan } = fixture(t);
  scan(2, '--words-file', 'absent.txt');
  scan(2, '--unknown-option');
  write('.git', 'gitdir: missing-folder\n');
  assert.match(scan(2).stderr, /не завершена/);
});
