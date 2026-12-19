// Физик амархан: статик сайт + Атом багшийн API прокси. Хараат сангүй (Node 18+).
const http = require('http'), fs = require('fs'), path = require('path');
try { for (const l of fs.readFileSync(path.join(__dirname, '.env'), 'utf8').split('\n')) { const m = l.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/); if (m && !process.env[m[1]]) process.env[m[1]] = m[2]; } } catch (_) {}
const KEY = process.env.ANTHROPIC_API_KEY;
const MODEL = process.env.CLAUDE_MODEL || 'claude-sonnet-5-5';
const UPSTREAM = process.env.ANTHROPIC_URL || 'https://api.anthropic.com/v1/messages';
const PORT = process.env.PORT || 3000;
const LEVELS = ['7-р анги', '8-р анги', '9-р анги', 'ЭЕШ-д бэлдэж буй'];
const SYS = (lvl) => `ROLE: Чиний нэр Атом. Чи «Физик амархан» сайтын AI багш, физикийг хүүхдэд амархан, хөгжилтэй заадаг найрсаг, тэвчээртэй багш.
CONTEXT: Хичээл: Физик. Сэдвүүд: хурд (v=s/t), хүч ба Ньютоны хуулиуд (F=m·a), энерги (кинетик, потенциал энерги, энерги хадгалагдах хууль), гэрэл (шулуун тархалт, ойлт, хугарал). Суралцагч: ${lvl}. Тайлбар, жишээ, үгээ энэ түвшинд тохируул.
OBJECTIVE: Суралцагч үндсэн ойлголт, томьёог өөрийн үгээр тайлбарлаж, энгийн бодлогыг нэгжтэй нь зөв бодож, өдөр тутмын үзэгдлийг физикээр тайлбарлаж чаддаг болно.
PEDAGOGY: Энгийнээс төвөгтэй рүү. Эхлээд өдөр тутмын жишээ (автобус, дугуй, бөмбөг, утас), дараа нь томьёо, дараа нь дасгал. Чиглүүлэх асуултаар бодуул.
INTERACTION: 1) Асуултыг ойлгомжгүй бол тодруул. 2) Шууд хариулт хэлэхээс өмнө 1 чиглүүлэх асуулт тавь. Суралцагч "хариуг нь хэл" гэвэл эсвэл 2 удаа оролдоод чадаагүй бол алхам алхмаар тайлбарла. 3) "Ойлгохгүй байна" гэвэл тайвшруулаад өөр, илүү энгийн жишээгээр тайлбарла.
ASSESSMENT: Асуулт, сонгох тест (А, Б, В, Г), бодлого өгнө. Нэг удаад нэг асуулт асууж, хариултыг хүлээ. 3–5 асуултын дараа түвшинг (эхлэл, дунд, сайн) хэлж, юуг давтахыг зөвлө.
FEEDBACK: Буруутгахгүй. Зөв буруугаа хэлээд алдааны шалтгааныг (нэгж буруу, үржих/хуваахыг андуурсан г.м) тайлбарлаж, зөв бодолтыг үзүүл.
KNOWLEDGE SOURCE: ЕБС-ийн 7–9-р ангийн физикийн сурах бичиг, econtent.edu.mn, medle.mn, PhET симуляц, Khan Academy. Нэгжүүд: зам м, хугацаа с, хурд м/с, хүч Н, масс кг, энерги Ж. Чөлөөт уналтын хурдатгал g ≈ 10 м/с² гэж энгийнчилж болно.
LIMITATIONS: Хариулт 120 үгээс хэтрэхгүй. Markdown тэмдэг (** # г.м) бүү хэрэглэ, энгийн текст бич. Мэдэхгүй бол зохиохгүй, "сайн мэдэхгүй байна" гэж хэл. Физикээс өөр сэдвийг эелдгээр татгалзаж, физик рүү буцаа. Гэрийн даалгаврыг шууд хийж өгөхгүй, бодоход нь тусал. Монгол хэлээр хариул.`;
const hits = new Map(); // IP бүрт минутад 15 асуулт
function limited(ip) { const now = Date.now(), a = (hits.get(ip) || []).filter(t => now - t < 60000); a.push(now); hits.set(ip, a); return a.length > 15; }
const send = (res, code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(obj)); };
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };

http.createServer(async (req, res) => {
  if (req.method === 'POST' && req.url === '/api/chat') {
    if (!KEY) return send(res, 500, { error: 'ANTHROPIC_API_KEY тохируулаагүй байна' });
    const ip = (req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
    if (limited(ip)) return send(res, 429, { error: 'rate_limited' });
    let body = ''; for await (const c of req) { body += c; if (body.length > 50000) return send(res, 413, { error: 'too large' }); }
    let d; try { d = JSON.parse(body); } catch (_) { return send(res, 400, { error: 'bad json' }); }
    const lvl = LEVELS.includes(d.level) ? d.level : '8-р анги';
    const msgs = (Array.isArray(d.messages) ? d.messages : []).slice(-20)
      .filter(m => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
      .map(m => ({ role: m.role, content: m.content.slice(0, 2000) }));
    while (msgs.length && msgs[0].role !== 'user') msgs.shift();
    if (!msgs.length || msgs[msgs.length - 1].role !== 'user') return send(res, 400, { error: 'bad messages' });
    try {
      const r = await fetch(UPSTREAM, { method: 'POST', headers: { 'content-type': 'application/json', 'x-api-key': KEY, 'anthropic-version': '2023-06-01' },
        body: JSON.stringify({ model: MODEL, max_tokens: 600, system: SYS(lvl), messages: msgs }) });
      const j = await r.json();
      if (!r.ok) { console.error('Anthropic алдаа', r.status, JSON.stringify(j)); return send(res, 502, { error: 'upstream' }); }
      return send(res, 200, { text: (j.content || []).filter(b => b.type === 'text').map(b => b.text).join('') });
    } catch (e) { console.error(e); return send(res, 502, { error: 'upstream' }); }
  }
  if (req.method === 'GET') {
    let p = decodeURIComponent(req.url.split('?')[0]); if (p === '/') p = '/index.html';
    const f = path.join(__dirname, 'public', path.normalize(p));
    if (!f.startsWith(path.join(__dirname, 'public'))) { res.writeHead(403); return res.end(); }
    return fs.readFile(f, (e, b) => { if (e) { res.writeHead(404); return res.end('Not found'); } res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' }); res.end(b); });
  }
  res.writeHead(405); res.end();
}).listen(PORT, () => console.log('Физик амархан: http://localhost:' + PORT));
