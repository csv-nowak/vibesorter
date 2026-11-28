// Standard-Einstellungen des Cockpits.
// Projektspezifische Ergänzungen kommen aus <Projekt>/.claude/cockpit.json
// (Vorlage: cockpit.example.json im Mod-Ordner).

/** Dateiendungen, in denen der DSGVO-Wächter Code prüft. Doku (.md, .txt) bleibt frei. */
export const CODE_EXTENSIONS = [
  'py', 'js', 'mjs', 'cjs', 'ts', 'tsx', 'jsx', 'vue', 'svelte', 'astro',
  'php', 'html', 'htm', 'css', 'scss', 'sh', 'rb', 'go', 'rs', 'java', 'kt', 'swift',
]

/** Immer erlaubte Hosts: lokale Adressen und reine Beispiel- oder Schema-Adressen. */
export const DEFAULT_ALLOWED_HOSTS = [
  'localhost', '127.0.0.1', '0.0.0.0', '[::1]', 'local', 'test',
  'example.com', 'example.org', 'example.net',
  'www.w3.org', 'w3.org', 'json-schema.org',
]

/** Bekannte Cloud-Dienste und Tracker, die personenbezogene Daten übertragen können. */
export const CLOUD_PATTERNS: { name: string; re: RegExp }[] = [
  { name: 'openai', re: /\bimport\s+openai\b|\bfrom\s+openai\s+import\b|['"]openai['"]/ },
  { name: 'anthropic', re: /\bimport\s+anthropic\b|\bfrom\s+anthropic\s+import\b|['"]@anthropic-ai\/sdk['"]/ },
  { name: 'google-ai', re: /google\.generativeai|\bfrom\s+google\s+import\s+genai\b|@google\/(generative-ai|genai)/ },
  { name: 'mistral-cloud', re: /\bfrom\s+mistralai\b|\bimport\s+mistralai\b|@mistralai\// },
  { name: 'cohere', re: /\bimport\s+cohere\b|['"]cohere-ai['"]/ },
  { name: 'aws', re: /\bimport\s+boto3\b|@aws-sdk\/|['"]aws-sdk['"]/ },
  { name: 'firebase', re: /\b(import|from)\s+firebase_admin\b|['"]firebase(-admin)?(\/[\w-]+)?['"]/ },
  { name: 'google-analytics', re: /\bgtag\s*\(|googletagmanager|google-analytics/ },
  { name: 'meta-pixel', re: /\bfbq\s*\(/ },
  { name: 'hotjar', re: /\bhotjar\b/i },
  { name: 'sentry', re: /@sentry\/|\bsentry_sdk\b/ },
]

/** Branches, auf die nie direkt gepusht wird. */
export const DEFAULT_PROTECTED_BRANCHES = ['main', 'master', 'production', 'live']

/** Dateien, die nie in einen Commit gehören. */
export const SECRET_FILE_PATTERNS: RegExp[] = [
  /(^|\/)\.env(\.(?!example$|sample$|template$)[\w.-]+)?$/,
  /\.(pem|key|p12|pfx|keystore|jks)$/,
  /(^|\/)id_(rsa|ed25519|ecdsa|dsa)(\.pub)?$/,
  /(^|\/)(credentials|secrets?|service[-_]account[\w-]*)\.json$/,
  /(^|\/)\.(netrc|npmrc|pypirc)$/,
]

/** Ziele, die rm -rf nie treffen darf. */
export const DANGEROUS_RM_TARGETS = ['/', '/*', '~', '~/', '$HOME', '.', './', '..', '../', '*', '.git', '.git/']

/** Wie lange eine Freigabe per /cockpit-freigabe gilt. */
export const RELEASE_WINDOW_MS = 10 * 60 * 1000

/** Mindestabstand zwischen zwei Sicherungs-Warnungen. */
export const WARN_INTERVAL_MS = 15 * 60 * 1000

/** Aufbau von <Projekt>/.claude/cockpit.json */
export type ProjectConfig = {
  dsgvo?: { enabled?: boolean; allowHosts?: string[]; allowServices?: string[] }
  git?: { protectedBranches?: string[] }
}
