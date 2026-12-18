// Полностью искусственные маркеры. Временный репозиторий создаётся только на время теста.
const fake = 'x'.repeat(36);
export const email = ['fixture', 'mail.invalid'].join('@');
export const marker = 'учебный-маркер';
export const samples = [
  ['email', email],
  ['phone', ['+7', '(000)', '000', '00', '00'].join(' ')],
  ['phone', ['+1', '202', '555', '0100'].join('-')],
  ['phone', ['8', '(800)', '000', '00', '00'].join(' ')],
  ['ip', [198, 51, 101, 42].join('.')],
  ['ip', ['2606', '4700', '', '1111'].join(':')],
  ['windows-path', ['C:', 'Users', 'fixture', 'notes'].join('\\')],
  ['api-key', 'sk-' + fake],
  ['github-token', 'ghp_' + fake],
  ['telegram-token', '0'.repeat(9) + ':' + fake],
  ['aws-key', 'AKIA' + 'X'.repeat(16)],
  ['private-key', ['-----BEGIN', 'OPENSSH', 'PRIVATE', 'KEY-----'].join(' ')],
  ['private-key', ['-----BEGIN', 'PRIVATE', 'KEY-----'].join(' ')],
  ['jwt', ['eyJhbGciOiJub25lIn0', 'e30', fake].join('.')],
  ['phone', ['+7', '900', '111-22-33'].join(' ')],
  ['phone', ['+7', '999', '0000000'].join('')],
  ['phone', ['8', '900', '111', '22', '33'].join('-')],
  ['ip', ['2001', '4860', '4860', '', '8888'].join(':')],
  ['ip', [8, 8, 8, 8].join('.')],
];

export const urlWithPassword = ['https://user:pass', 'files.example.invalid/path'].join('@');
export const noReply = ['12345+fixture', 'users.noreply.github.com'].join('@');
export const nonPhones = [
  '{"when": 1792512707798}', 'const seed = 2026111040', '8000000000',
  '89001112233', '79990000000', '2026-11-10 10:40:00',
  '<path d="M1 0 8 0 0 0 0 0 0 0 0 0 10 0Z" />',
];
export const casts = [
  "(payload->>'from')::date", 'value::decimal', 'row::bigint', 'id::text',
  'items::boolean', 'value::double precision', 'field::character varying', '::',
];

export const clean = [
  'Chrome/' + [120, 0, 0, 0].join('.') + ' Safari/537.36',
  'hello@example.com, qa@example.org, demo@example.net, stage@example.test',
  '127.0.0.1 10.1.1.1 172.16.0.1 172.31.255.255 192.168.10.100 169.254.1.2',
  '192.0.2.1 198.51.100.15 203.0.113.254 0.0.0.0',
  '::1 :: fc00::1 fe80::42 2001:db8::1',
  '::ffff:127.0.0.1 ::ffff:192.0.2.1 ::ffff:c0a8:101 3fff::1234',
  'v1.2.3 2026-11-01 10:30 ~3 400 тестов; 67/67, 70/76',
].join('\n');
