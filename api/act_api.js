// Vercel Serverless Function: Act API (Firebase RTDB Backend for Etkinlik Yönetimi)
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';

// Lazy-load 2.2 MB seed bundle only when explicit seed is requested (huge cold-start speedup)
async function loadSeedData() {
  const mod = await import('../lib/act_seed_data.js');
  return mod.seedData;
}

const FIREBASE_DB_URL = "https://klbk-620b0-default-rtdb.europe-west1.firebasedatabase.app";

// High-performance in-memory cache for serverless warmth
let cache = {
  studies: null,
  studiesTime: 0,
  assignments: null,
  assignmentsTime: 0,
  fileList: null,
  fileListTime: 0
};
const CACHE_TTL = 15000; // 15 seconds TTL

function invalidateCache() {
  cache.studies = null;
  cache.assignments = null;
  cache.fileList = null;
}

function sinifIsmiTemizle(s) {
  if (!s) return "";
  return String(s).replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
}

// Firebase keys cannot contain control chars (newline, tab...) or . $ # [ ] /
function calismaIsmiTemizle(s) {
  return String(s || '')
    .replace(/[\u0000-\u001F\u007F]+/g, ' ')
    .replace(/[.$#\[\]\/]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

async function fb(endpoint, method = 'GET', data = null, extraQuery = '') {
  const secret = process.env.FIREBASE_SECRET || '';
  let queryParts = [];
  if (secret) queryParts.push(`auth=${encodeURIComponent(secret)}`);
  if (extraQuery) queryParts.push(extraQuery.replace(/^[?&]/, ''));
  const qs = queryParts.length ? `?${queryParts.join('&')}` : '';

  const url = `${FIREBASE_DB_URL}/app_store/act_store/${endpoint}.json${qs}`;

  const opts = {
    method,
    headers: { 'Content-Type': 'application/json' }
  };
  if (data !== null && (method === 'POST' || method === 'PUT' || method === 'PATCH')) {
    opts.body = JSON.stringify(data);
  }

  try {
    const res = await fetch(url, opts);
    if (!res.ok) {
      const errText = await res.text();
      console.error(`Firebase error [${method} ${endpoint}]:`, res.status, errText);
      return null;
    }
    return await res.json();
  } catch (err) {
    console.error(`Firebase fetch exception [${method} ${endpoint}]:`, err.message);
    return null;
  }
}

async function getCachedStudies() {
  const now = Date.now();
  if (cache.studies && (now - cache.studiesTime < CACHE_TTL)) {
    return cache.studies;
  }
  const data = await fb('studies') || {};
  cache.studies = data;
  cache.studiesTime = now;
  return data;
}

async function getCachedAssignments() {
  const now = Date.now();
  if (cache.assignments && (now - cache.assignmentsTime < CACHE_TTL)) {
    return cache.assignments;
  }
  const data = await fb('assignments') || {};
  cache.assignments = data;
  cache.assignmentsTime = now;
  return data;
}

// Auto-seed if database is empty or explicitly requested
async function ensureSeeded() {
  try {
    const currentStudies = await fb('studies');
    if (!currentStudies || Object.keys(currentStudies).length === 0) {
      console.log('Seeding initial data to Firebase...');
      const seedData = await loadSeedData();
      if (seedData) {
        if (seedData.studies) await fb('studies', 'PUT', seedData.studies);
        if (seedData.assignments) await fb('assignments', 'PUT', seedData.assignments);
        if (seedData.evaluations) await fb('evaluations', 'PUT', seedData.evaluations);
        if (seedData.study_groups) await fb('study_groups', 'PUT', seedData.study_groups);
        if (seedData.class_groups) await fb('class_groups', 'PUT', seedData.class_groups);
        if (seedData.students) await fb('students', 'PUT', seedData.students);
        if (seedData.json_files) await fb('json_files', 'PUT', seedData.json_files);
        console.log('Seed completed successfully!');
        return true;
      }
    }
  } catch (e) {
    console.error('Seed check error:', e);
  }
  return false;
}

export default async function handler(req, res) {
  // CORS headers
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  const urlObj = new URL(req.url, 'http://localhost');
  let pathname = urlObj.pathname;
  // Strip query and /api/ prefix if present
  let routeName = pathname.replace(/^\/api\//, '').replace(/^\//, '');
  if (!routeName || routeName === 'act_api.js' || routeName === 'act_api') {
    routeName = req.query.action || (req.body && req.body.action) || '';
  }

  // Google Apps Script Drive Proxy (CORS & 302 Redirect Bypass + Direct Drive Binary Download)
  if (routeName === 'driveProxy' || routeName === 'drive_proxy') {
    if (req.method === 'GET') {
      const driveId = String((req.query && req.query.id) || '').trim();
      if (!driveId || !/^[a-zA-Z0-9_-]{10,}$/.test(driveId)) {
        return res.status(400).json({ ok: false, error: 'Geçersiz Google Drive dosya kimliği.' });
      }
      try {
        let dlUrl = `https://drive.usercontent.google.com/download?id=${encodeURIComponent(driveId)}&export=download`;
        let dlRes = await fetch(dlUrl, { redirect: 'follow' });
        let ct = dlRes.headers.get('content-type') || '';
        if (ct.includes('text/html')) {
          const html = await dlRes.text();
          const confirmMatch = html.match(/confirm=([a-zA-Z0-9_-]+)/);
          if (confirmMatch) {
            dlRes = await fetch(`${dlUrl}&confirm=${encodeURIComponent(confirmMatch[1])}`, { redirect: 'follow' });
            ct = dlRes.headers.get('content-type') || '';
          } else {
            dlRes = await fetch(`https://drive.google.com/uc?export=download&id=${encodeURIComponent(driveId)}`, { redirect: 'follow' });
            ct = dlRes.headers.get('content-type') || '';
          }
        }
        if (!dlRes.ok) {
          return res.status(dlRes.status).json({ ok: false, error: 'Drive dosyası indirilemedi (HTTP ' + dlRes.status + ').' });
        }
        if (ct.includes('text/html')) {
          return res.status(403).json({ ok: false, error: 'Drive dosyası paylaşıma açık değil veya bulunamadı.' });
        }
        const buf = Buffer.from(await dlRes.arrayBuffer());
        res.setHeader('Content-Type', ct || 'application/octet-stream');
        res.setHeader('Cache-Control', 'public, max-age=3600');
        return res.status(200).send(buf);
      } catch (err) {
        return res.status(500).json({
          ok: false,
          error: 'Drive indirme hatası: ' + (err && err.message ? err.message : String(err))
        });
      }
    }

    if (req.method !== 'POST') {
      return res.status(405).json({ ok: false, error: 'Method not allowed' });
    }
    try {
      let body = req.body;
      if (typeof body === 'string') body = JSON.parse(body);
      const { gasUrl, payload } = body || {};
      if (!gasUrl || typeof gasUrl !== 'string') {
        return res.status(400).json({ ok: false, error: 'Apps Script URL eksik.' });
      }
      const cleanUrl = gasUrl.trim();
      if (!cleanUrl.startsWith('https://script.google.com/macros/') &&
        !cleanUrl.startsWith('https://script.googleusercontent.com/')) {
        return res.status(400).json({ ok: false, error: 'Geçersiz Google Apps Script URL adresi.' });
      }
      const gasRes = await fetch(cleanUrl, {
        method: 'POST',
        redirect: 'follow',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(payload || {})
      });
      const text = await gasRes.text();
      try {
        return res.status(200).json(JSON.parse(text));
      } catch (parseErr) {
        if (text && (text.includes('accounts.google.com') || text.includes('ServiceLogin'))) {
          return res.status(200).json({
            ok: false,
            error: 'Apps Script oturum sayfasına yönlendirdi. Dağıtım ayarında "Erişimi olan kullanıcılar: Herkes" seçilip yeni dağıtım olarak yayınlanmalıdır.'
          });
        }
        return res.status(200).json({
          ok: false,
          error: 'Apps Script geçersiz yanıt döndü (HTTP ' + gasRes.status + '). Lütfen en son kodu Yeni Dağıtım ile yayınlayın.'
        });
      }
    } catch (err) {
      return res.status(500).json({
        ok: false,
        error: 'Sunucu proxy hatası: ' + (err && err.message ? err.message : String(err))
      });
    }
  }

  // Öğretmen Soru Kağıdı / Medya Bulut Dosya Kataloğu (Firebase du_store/teacher_files)
  if (routeName === 'cloudFiles' || routeName === 'cloud_files') {
    const secret = process.env.FIREBASE_SECRET || '';
    const qs = secret ? `?auth=${encodeURIComponent(secret)}` : '';
    const cfFb = async (subPath, method = 'GET', bodyData = null) => {
      const suffix = subPath ? `/${subPath}` : '';
      const url = `${FIREBASE_DB_URL}/app_store/du_store/teacher_files${suffix}.json${qs}`;
      const opts = { method, headers: { 'Content-Type': 'application/json' } };
      if (bodyData !== null && method !== 'GET' && method !== 'DELETE') {
        opts.body = JSON.stringify(bodyData);
      }
      const r = await fetch(url, opts);
      if (!r.ok) {
        const t = await r.text();
        throw new Error(`Firebase HTTP ${r.status}: ${t}`);
      }
      return r.json();
    };

    const toSafeKey = (s) => String(s || '').replace(/[.$#\[\]\/\u0000-\u001F\u007F]/g, '_');

    try {
      if (req.method === 'GET') {
        const [settingsRes, filesMap] = await Promise.all([
          fetch(`${FIREBASE_DB_URL}/app_store/du_store/settings.json${qs}`).then(r => r.ok ? r.json() : null).catch(() => null),
          cfFb('', 'GET')
        ]);
        const files = filesMap && typeof filesMap === 'object'
          ? Object.values(filesMap).filter(Boolean).sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0))
          : [];
        return res.status(200).json({
          ok: true,
          settings: settingsRes || null,
          files
        });
      }

      if (req.method === 'POST') {
        let body = req.body;
        if (typeof body === 'string') body = JSON.parse(body);
        const { op } = body || {};

        if (op === 'register') {
          const { name, url, fileId, mimeType, owner } = body || {};
          if (!name || !url) {
            return res.status(400).json({ ok: false, error: 'Dosya adı ve bağlantısı gereklidir.' });
          }
          const key = toSafeKey(name);
          const now = Date.now();
          const record = {
            name,
            url,
            fileId: fileId || '',
            mimeType: mimeType || '',
            owner: owner || '',
            created_at: new Date(now).toLocaleString('tr-TR'),
            timestamp: now
          };
          await cfFb(encodeURIComponent(key), 'PUT', record);
          return res.status(200).json({ ok: true, file: record });
        }

        if (op === 'delete') {
          const { name } = body || {};
          if (!name) {
            return res.status(400).json({ ok: false, error: 'Silinecek dosya adı eksik.' });
          }
          const key = toSafeKey(name);
          const existing = await cfFb(encodeURIComponent(key), 'GET');
          await cfFb(encodeURIComponent(key), 'DELETE');
          return res.status(200).json({
            ok: true,
            fileId: (existing && existing.fileId) || ''
          });
        }

        return res.status(400).json({ ok: false, error: 'Geçersiz işlem (op).' });
      }

      return res.status(405).json({ ok: false, error: 'Method not allowed' });
    } catch (err) {
      return res.status(500).json({ ok: false, error: err && err.message ? err.message : String(err) });
    }
  }

  // Dijital Ödev Dosya Aktarma Sistemi (du.html) API
  if (routeName === 'duApi' || routeName === 'du_api') {
    const secret = process.env.FIREBASE_SECRET || '';
    const qs = secret ? `?auth=${secret}` : '';
    const duFb = async (subPath, method = 'GET', bodyData = null) => {
      const url = `${FIREBASE_DB_URL}/app_store/du_store/${subPath}.json${qs}`;
      const opts = { method, headers: { 'Content-Type': 'application/json' } };
      if (bodyData !== null && method !== 'GET' && method !== 'DELETE') {
        opts.body = JSON.stringify(bodyData);
      }
      const r = await fetch(url, opts);
      if (!r.ok) {
        const t = await r.text();
        throw new Error(`Firebase HTTP ${r.status}: ${t}`);
      }
      return r.json();
    };

    try {
      const hashPin = (pin) => crypto.createHash('sha256').update(String(pin || '')).digest('hex');

      if (req.method === 'GET') {
        const studentNo = req.query && req.query.studentNo ? String(req.query.studentNo).trim() : '';
        const includeSubmissions = req.query && req.query.includeSubmissions === '1';
        const [settings, assignments, allSubs, rawStudents] = await Promise.all([
          duFb('settings', 'GET'),
          duFb('assignments', 'GET'),
          (studentNo || includeSubmissions) ? duFb('submissions', 'GET') : Promise.resolve(null),
          includeSubmissions
            ? fetch(`${FIREBASE_DB_URL}/app_store/klbk_data_admin/students.json${qs}`).then(r => r.ok ? r.json() : null).catch(() => null)
            : Promise.resolve(null)
        ]);

        let studentsArr = [];
        if (includeSubmissions) {
          let stSource = rawStudents;
          if (!stSource) {
            stSource = await fetch(`${FIREBASE_DB_URL}/school/students.json${qs}`).then(r => r.ok ? r.json() : null).catch(() => null);
          }
          if (!stSource) {
            stSource = await fetch(`${FIREBASE_DB_URL}/app_store/klbk_students.json${qs}`).then(r => r.ok ? r.json() : null).catch(() => null);
          }
          if (typeof stSource === 'string') {
            try { stSource = JSON.parse(stSource); } catch (_) { stSource = null; }
          }
          if (Array.isArray(stSource)) {
            studentsArr = stSource.filter(Boolean);
          } else if (stSource && typeof stSource === 'object') {
            studentsArr = Object.values(stSource).filter(Boolean);
          }
          studentsArr = studentsArr.map(s => ({
            no: s.no != null ? String(s.no).trim() : '',
            name: s.name || s.ad || '',
            class: s.class || s.sinif || ''
          })).filter(s => s.no);
        }

        const studentSubmissions = {};
        if (studentNo && allSubs && typeof allSubs === 'object') {
          for (const [hwId, byStudent] of Object.entries(allSubs)) {
            if (byStudent && byStudent[studentNo]) {
              const s = byStudent[studentNo];
              // Güvenlik: fileUrl ve pinHash gizlenir, yalnızca şifre doğrulaması sonrası verilir
              studentSubmissions[hwId] = {
                hasSubmission: true,
                fileName: s.fileName || '',
                uploadedAt: s.uploadedAt || 0,
                updatedAt: s.updatedAt || 0
              };
            }
          }
        }

        const teacherSubmissions = [];
        if (includeSubmissions && allSubs && typeof allSubs === 'object') {
          for (const [hwId, byStudent] of Object.entries(allSubs)) {
            if (!byStudent || typeof byStudent !== 'object') continue;
            for (const [sNo, s] of Object.entries(byStudent)) {
              if (!s) continue;
              teacherSubmissions.push({
                assignmentId: hwId,
                studentNo: s.studentNo || sNo,
                studentName: s.studentName || '',
                studentClass: s.studentClass || '',
                fileName: s.fileName || '',
                fileUrl: s.fileUrl || '',
                fileSize: s.fileSize || 0,
                uploadedAt: s.uploadedAt || 0,
                updatedAt: s.updatedAt || 0
              });
            }
          }
        }

        return res.status(200).json({
          ok: true,
          settings: settings || { rootFolderUrl: '', gasUrl: '', maxFileSizeMb: 25, cloudType: 'Google Drive' },
          assignments: assignments || {},
          studentSubmissions,
          ...(includeSubmissions ? { submissions: teacherSubmissions, students: studentsArr } : {})
        });
      }

      if (req.method === 'POST') {
        let body = req.body;
        if (typeof body === 'string') body = JSON.parse(body);
        const { op } = body || {};

        if (op === 'saveSettings') {
          const settingsPayload = {
            ...(body.settings || {}),
            updatedAt: Date.now()
          };
          await duFb('settings', 'PUT', settingsPayload);
          return res.status(200).json({ ok: true, settings: settingsPayload });
        }

        if (op === 'saveAssignment') {
          const item = body.assignment || {};
          if (!item.id) return res.status(400).json({ ok: false, error: 'Ödev ID eksik.' });
          await duFb(`assignments/${encodeURIComponent(item.id)}`, 'PUT', item);
          return res.status(200).json({ ok: true, assignment: item });
        }

        if (op === 'deleteAssignment') {
          const id = body.id;
          if (!id) return res.status(400).json({ ok: false, error: 'Ödev ID eksik.' });
          await duFb(`assignments/${encodeURIComponent(id)}`, 'DELETE');
          return res.status(200).json({ ok: true });
        }

        if (op === 'verifySubmissionPin') {
          const { assignmentId, studentNo, pin } = body || {};
          if (!assignmentId || !studentNo || !/^\d{6}$/.test(String(pin || ''))) {
            return res.status(400).json({ ok: false, error: 'Geçerli 6 rakamlı şifre giriniz.' });
          }
          const existing = await duFb(`submissions/${encodeURIComponent(assignmentId)}/${encodeURIComponent(String(studentNo))}`, 'GET');
          if (!existing) {
            return res.status(404).json({ ok: false, error: 'Kayıtlı teslim bulunamadı.' });
          }
          if (existing.pinHash !== hashPin(pin)) {
            return res.status(403).json({ ok: false, error: 'Girdiğiniz 6 rakamlı şifre hatalı!' });
          }
          return res.status(200).json({
            ok: true,
            submission: {
              fileName: existing.fileName,
              fileUrl: existing.fileUrl,
              driveFileId: existing.driveFileId || '',
              uploadedAt: existing.uploadedAt,
              updatedAt: existing.updatedAt
            }
          });
        }

        if (op === 'saveSubmission') {
          const { assignmentId, studentNo, pin, submission } = body || {};
          if (!assignmentId || !studentNo || !submission) {
            return res.status(400).json({ ok: false, error: 'Eksik teslim bilgisi.' });
          }
          if (!/^\d{6}$/.test(String(pin || ''))) {
            return res.status(400).json({ ok: false, error: '6 rakamlı geçerli bir şifre belirlemelisiniz.' });
          }
          const subPath = `submissions/${encodeURIComponent(assignmentId)}/${encodeURIComponent(String(studentNo))}`;
          const existing = await duFb(subPath, 'GET');
          if (existing && existing.pinHash) {
            if (existing.pinHash !== hashPin(pin)) {
              return res.status(403).json({ ok: false, error: 'Mevcut dosyayı değiştirmek için doğru 6 rakamlı şifreyi girmelisiniz.' });
            }
          }
          const now = Date.now();
          const record = {
            assignmentId,
            studentNo: String(studentNo),
            studentName: submission.studentName || '',
            studentClass: submission.studentClass || '',
            fileName: submission.fileName || '',
            fileUrl: submission.fileUrl || '',
            driveFileId: submission.driveFileId || '',
            fileSize: submission.fileSize || 0,
            pinHash: existing && existing.pinHash ? existing.pinHash : hashPin(pin),
            uploadedAt: existing && existing.uploadedAt ? existing.uploadedAt : now,
            updatedAt: now
          };
          await duFb(subPath, 'PUT', record);
          return res.status(200).json({
            ok: true,
            oldDriveFileId: existing && existing.driveFileId ? existing.driveFileId : '',
            submission: {
              hasSubmission: true,
              fileName: record.fileName,
              uploadedAt: record.uploadedAt,
              updatedAt: record.updatedAt
            }
          });
        }

        if (op === 'deleteSubmission') {
          const { assignmentId, studentNo, pin } = body || {};
          if (!assignmentId || !studentNo || !/^\d{6}$/.test(String(pin || ''))) {
            return res.status(400).json({ ok: false, error: 'Silme işlemi için 6 rakamlı geçerli şifre giriniz.' });
          }
          const subPath = `submissions/${encodeURIComponent(assignmentId)}/${encodeURIComponent(String(studentNo))}`;
          const existing = await duFb(subPath, 'GET');
          if (!existing) {
            return res.status(404).json({ ok: false, error: 'Silinecek teslim bulunamadı.' });
          }
          if (existing.pinHash !== hashPin(pin)) {
            return res.status(403).json({ ok: false, error: 'Girdiğiniz 6 rakamlı şifre hatalı!' });
          }
          await duFb(subPath, 'DELETE');
          return res.status(200).json({
            ok: true,
            deletedDriveFileId: existing.driveFileId || ''
          });
        }

        return res.status(400).json({ ok: false, error: 'Geçersiz işlem (op).' });
      }

      return res.status(405).json({ ok: false, error: 'Method not allowed' });
    } catch (err) {
      return res.status(500).json({ ok: false, error: err && err.message ? err.message : String(err) });
    }
  }

  // Katılım Formu Sistemi (kf.html & ogrenci.html k+numara) API
  if (routeName === 'kfApi' || routeName === 'kf_api') {
    const secret = process.env.FIREBASE_SECRET || '';
    const qs = secret ? `?auth=${secret}` : '';
    const kfFb = async (subPath, method = 'GET', bodyData = null) => {
      const url = `${FIREBASE_DB_URL}/app_store/kf_store/${subPath}.json${qs}`;
      const opts = { method, headers: { 'Content-Type': 'application/json' } };
      if (bodyData !== null && method !== 'GET' && method !== 'DELETE') {
        opts.body = JSON.stringify(bodyData);
      }
      const r = await fetch(url, opts);
      if (!r.ok) {
        const t = await r.text();
        throw new Error(`Firebase HTTP ${r.status}: ${t}`);
      }
      return r.json();
    };

    try {
      if (req.method === 'GET') {
        const studentNo = req.query && req.query.studentNo ? String(req.query.studentNo).trim() : '';
        const includeResponses = req.query && req.query.includeResponses === '1';

        const [forms, allResponses, rawStudents] = await Promise.all([
          kfFb('forms', 'GET'),
          (studentNo || includeResponses) ? kfFb('responses', 'GET') : Promise.resolve(null),
          includeResponses
            ? fetch(`${FIREBASE_DB_URL}/app_store/klbk_data_admin/students.json${qs}`).then(r => r.ok ? r.json() : null).catch(() => null)
            : Promise.resolve(null)
        ]);

        let studentsArr = [];
        if (includeResponses) {
          let stSource = rawStudents;
          if (!stSource) {
            stSource = await fetch(`${FIREBASE_DB_URL}/school/students.json${qs}`).then(r => r.ok ? r.json() : null).catch(() => null);
          }
          if (!stSource) {
            stSource = await fetch(`${FIREBASE_DB_URL}/app_store/klbk_students.json${qs}`).then(r => r.ok ? r.json() : null).catch(() => null);
          }
          if (typeof stSource === 'string') {
            try { stSource = JSON.parse(stSource); } catch (_) { stSource = null; }
          }
          if (Array.isArray(stSource)) {
            studentsArr = stSource.filter(Boolean);
          } else if (stSource && typeof stSource === 'object') {
            studentsArr = Object.values(stSource).filter(Boolean);
          }
          studentsArr = studentsArr.map(s => ({
            no: s.no != null ? String(s.no).trim() : '',
            name: `${s.name || s.ad || ''} ${s.surname || s.soyad || ''}`.trim(),
            class: s.class || s.sinif || ''
          })).filter(s => s.no);
        }

        const studentResponses = {};
        if (studentNo && allResponses && typeof allResponses === 'object') {
          for (const [formId, byStudent] of Object.entries(allResponses)) {
            if (byStudent && byStudent[studentNo]) {
              studentResponses[formId] = byStudent[studentNo];
            }
          }
        }

        const flatResponses = [];
        if (includeResponses && allResponses && typeof allResponses === 'object') {
          for (const [formId, byStudent] of Object.entries(allResponses)) {
            if (!byStudent || typeof byStudent !== 'object') continue;
            for (const [sNo, resp] of Object.entries(byStudent)) {
              if (!resp) continue;
              flatResponses.push({
                formId,
                studentNo: resp.studentNo || sNo,
                studentName: resp.studentName || '',
                studentClass: resp.studentClass || '',
                answers: resp.answers || {},
                submittedAt: resp.submittedAt || 0,
                updatedAt: resp.updatedAt || 0
              });
            }
          }
        }

        return res.status(200).json({
          ok: true,
          forms: forms || {},
          studentResponses,
          ...(includeResponses ? { responses: flatResponses, students: studentsArr } : {})
        });
      }

      if (req.method === 'POST') {
        let body = req.body;
        if (typeof body === 'string') body = JSON.parse(body);
        const { op } = body || {};

        if (op === 'saveForm') {
          const form = body.form || {};
          if (!form.id) return res.status(400).json({ ok: false, error: 'Form ID eksik.' });
          if (!form.title || !String(form.title).trim()) {
            return res.status(400).json({ ok: false, error: 'Katılım Formu adı zorunludur.' });
          }
          form.updatedAt = Date.now();
          if (!form.createdAt) form.createdAt = form.updatedAt;
          await kfFb(`forms/${encodeURIComponent(form.id)}`, 'PUT', form);
          return res.status(200).json({ ok: true, form });
        }

        if (op === 'setFormStatus') {
          const { id, status } = body || {};
          if (!id || !['draft', 'published'].includes(status)) {
            return res.status(400).json({ ok: false, error: 'Geçersiz form veya durum.' });
          }
          const existing = await kfFb(`forms/${encodeURIComponent(id)}`, 'GET');
          if (!existing) {
            return res.status(404).json({ ok: false, error: 'Form bulunamadı.' });
          }
          existing.status = status;
          existing.updatedAt = Date.now();
          await kfFb(`forms/${encodeURIComponent(id)}`, 'PUT', existing);
          return res.status(200).json({ ok: true, form: existing });
        }

        if (op === 'deleteForm') {
          const { id } = body || {};
          if (!id) return res.status(400).json({ ok: false, error: 'Form ID eksik.' });
          await Promise.all([
            kfFb(`forms/${encodeURIComponent(id)}`, 'DELETE'),
            kfFb(`responses/${encodeURIComponent(id)}`, 'DELETE').catch(() => null)
          ]);
          return res.status(200).json({ ok: true });
        }

        if (op === 'submitResponse') {
          const { formId, studentNo, studentName, studentClass, answers } = body || {};
          if (!formId || !studentNo) {
            return res.status(400).json({ ok: false, error: 'Form veya öğrenci bilgisi eksik.' });
          }
          const form = await kfFb(`forms/${encodeURIComponent(formId)}`, 'GET');
          if (!form) {
            return res.status(404).json({ ok: false, error: 'Katılım formu bulunamadı.' });
          }
          if (form.status !== 'published') {
            return res.status(403).json({ ok: false, error: 'Bu katılım formu şu anda yayında değil.' });
          }
          if (form.dueDate) {
            const dueTs = new Date(form.dueDate).getTime();
            if (!isNaN(dueTs) && dueTs > 0 && Date.now() > dueTs) {
              return res.status(403).json({ ok: false, error: 'Bu katılım formunun son katılım süresi dolmuştur.' });
            }
          }
          const cleanNo = String(studentNo).trim();
          const respPath = `responses/${encodeURIComponent(formId)}/${encodeURIComponent(cleanNo)}`;
          const existing = await kfFb(respPath, 'GET');
          const now = Date.now();
          const record = {
            formId,
            studentNo: cleanNo,
            studentName: String(studentName || '').trim(),
            studentClass: String(studentClass || '').trim(),
            answers: answers && typeof answers === 'object' ? answers : {},
            submittedAt: existing && existing.submittedAt ? existing.submittedAt : now,
            updatedAt: now
          };
          await kfFb(respPath, 'PUT', record);
          return res.status(200).json({ ok: true, response: record });
        }

        return res.status(400).json({ ok: false, error: 'Geçersiz işlem (op).' });
      }

      return res.status(405).json({ ok: false, error: 'Method not allowed' });
    } catch (err) {
      return res.status(500).json({ ok: false, error: err && err.message ? err.message : String(err) });
    }
  }

  // Handle explicit seed command
  if (req.query.action === 'seed' || req.query.seed === 'true') {
    const seedData = await loadSeedData();
    if (seedData) {
      if (seedData.studies) await fb('studies', 'PUT', seedData.studies);
      if (seedData.assignments) await fb('assignments', 'PUT', seedData.assignments);
      if (seedData.evaluations) await fb('evaluations', 'PUT', seedData.evaluations);
      if (seedData.study_groups) await fb('study_groups', 'PUT', seedData.study_groups);
      if (seedData.class_groups) await fb('class_groups', 'PUT', seedData.class_groups);
      if (seedData.students) await fb('students', 'PUT', seedData.students);
      if (seedData.json_files) await fb('json_files', 'PUT', seedData.json_files);
      return res.status(200).json({ status: 'ok', seeded: true });
    }
    return res.status(500).json({ error: 'Seed data not loaded' });
  }

  // Database is already live seeded

  try {
    // ----------------------------------------------------
    // 1. /calismaGetir?isim=...
    // ----------------------------------------------------
    if (routeName === 'calismaGetir') {
      const isim = req.query.isim;
      if (!isim) return res.status(400).json({ error: 'Missing isim' });

      // HIGH SPEED BATCH ENDPOINT FOR SEKME3 (Çalışma Süreci)
      if (isim === 'all_assignments' || isim === 'qqq_all') {
        const [assignments, studies] = await Promise.all([
          fb('assignments').then(r => r || {}),
          fb('studies').then(r => r || {})
        ]);
        const list = Object.values(assignments)
          .filter(a => {
            const st = studies[a.study_name] || Object.values(studies).find(s => s.name === a.study_name);
            return st && !st.is_archived;
          })
          .map(a => ({
            id: `qqq${String(a.class_name).replace(/\s/g, '')}${a.study_name}`,
            sinif: a.class_name,
            calisma: a.study_name,
            yontem: a.method || 'Grup',
            ...(a.settings || {})
          }));
        res.setHeader('Cache-Control', 'no-store, max-age=0');
        return res.status(200).json(list);
      }

      // Case A: qwx (Study Content)
      if (isim.startsWith('qwx')) {
        const name = isim.replace(/^qwx/, '').replace(/\.json$/, '');
        const studies = await fb('studies') || {};
        const found = studies[name] || Object.values(studies).find(s => s.name === name);
        if (found && found.content) {
          return res.status(200).json(found.content);
        }
        return res.status(404).send('Not Found');
      }

      // Case B: qqq (Assignment)
      if (isim.startsWith('qqq')) {
        const assignments = await fb('assignments') || {};
        const cleanSearch = isim.replace(/\.json$/, '').toLowerCase();
        let found = null;
        for (const a of Object.values(assignments)) {
          const c1 = `qqq${String(a.class_name).replace(/\s/g, '')}${a.study_name}`.toLowerCase();
          const c2 = `qqq${a.class_name}${a.study_name}`.toLowerCase();
          if (c1 === cleanSearch || c2 === cleanSearch || cleanSearch.includes(c1) || c1.includes(cleanSearch)) {
            found = a;
            break;
          }
        }
        if (found) {
          const qqqId = `qqq${String(found.class_name).replace(/\s/g, '')}${found.study_name}`;
          return res.status(200).json({
            id: qqqId,
            sinif: found.class_name,
            calisma: found.study_name,
            yontem: found.method || 'Grup',
            ...(found.settings || {})
          });
        }
        return res.status(404).send('Not Found');
      }

      // Case C: www_ (Evaluations for a study)
      if (isim.startsWith('www_')) {
        const name = isim.replace(/^www_/, '').replace(/\.json$/, '').trim();
        const evalsNode = await fb(`evaluations/${encodeURIComponent(name)}`) || {};
        const list = [];
        for (const [key, row] of Object.entries(evalsNode)) {
          if (key === 'AYARLAR' || row.student_school_no === 'AYARLAR') {
            list.push(row.answers || row);
          } else {
            let cev = [];
            if (row.answers) {
              if (Array.isArray(row.answers)) cev = row.answers;
              else if (row.answers.cevaplar && Array.isArray(row.answers.cevaplar)) cev = row.answers.cevaplar;
              else if (row.answers.answers && Array.isArray(row.answers.answers)) cev = row.answers.answers;
            }
            list.push({
              ogrenciNo: row.student_school_no || key,
              adSoyad: row.student_name || row.adSoyad || '',
              sinif: row.class_name || '',
              cevaplar: cev,
              puanlar: row.scores || {},
              girisSayisi: row.entry_count || 0,
              degerlendirme: row.evaluation || {}
            });
          }
        }
        return res.status(200).json(list);
      }

      // Case D: Groups (ggg... or ...Grupları.json)
      if (isim.startsWith('ggg')) {
        const cleanSearch = isim.replace(/\.json$/, '').toLowerCase();
        const studyGroups = await fb('study_groups') || {};
        let found = null;
        for (const g of Object.values(studyGroups)) {
          const c1 = `ggg${g.study_name}${g.class_name}`.replace(/\s/g, '').toLowerCase();
          const c2 = `ggg${g.study_name}${g.class_name}`.toLowerCase();
          if (c1 === cleanSearch || c2 === cleanSearch || cleanSearch.includes(c1)) {
            found = g;
            break;
          }
        }
        if (found) return res.status(200).json(found.groups_data || []);
        return res.status(404).send('Not Found');
      }

      if (isim.endsWith('Grupları.json')) {
        const cName = isim.replace('Grupları.json', '').trim();
        const classGroups = await fb('class_groups') || {};
        const found = classGroups[cName] || Object.values(classGroups).find(cg => cg.class_name === cName || sinifIsmiTemizle(cg.class_name) === sinifIsmiTemizle(cName));
        if (found) return res.status(200).json(found.groups_data || []);
        return res.status(404).send('Not Found');
      }

      // Case E: veritabani.json (or data/veritabani.json)
      if (isim === 'veritabani.json' || isim === 'data/veritabani.json') {
        const students = await fb('students') || {};
        const grouped = {};
        for (const s of Object.values(students)) {
          const cName = s.class_name || 'GENEL';
          if (!grouped[cName]) grouped[cName] = [];
          grouped[cName].push({
            "Okul Numaranız": s.school_no,
            "Adınız Soyadınız": s.name,
            "Sınıfınız": s.class_name,
            "Telefon numaranız": s.phone,
            "Velinizin telefon numarası": s.parent_phone,
            "E-Posta Adresiniz": s.email,
            "Drive Klasörünüzün linki": s.drive_link,
            ...(s.extra_info || {})
          });
        }
        return res.status(200).json(grouped);
      }

      return res.status(404).send('Not Found');
    }

    // ----------------------------------------------------
    // 2. /listeCalismalar (Optimized with Cache & Shallow)
    // ----------------------------------------------------
    if (routeName === 'listeCalismalar') {
      // Always fresh: per-instance caches are not shared across serverless instances,
      // so a just-saved study could be missing from a cached list.
      const [studies, assignments, evalsKeys, sGroups, cGroups] = await Promise.all([
        fb('studies').then(r => r || {}),
        fb('assignments').then(r => r || {}),
        fb('evaluations', 'GET', null, 'shallow=true').then(r => r || {}),
        fb('study_groups', 'GET', null, 'shallow=true').then(r => r || {}),
        fb('class_groups', 'GET', null, 'shallow=true').then(r => r || {})
      ]);

      const files = [];
      for (const s of Object.values(studies)) {
        if (s && typeof s === 'object' && s.name && !s.is_archived) {
          files.push(`qwx${s.name}.json`);
        }
      }

      for (const a of Object.values(assignments)) {
        const st = studies[a.study_name] || Object.values(studies).find(s => s && s.name === a.study_name);
        if (!st || !st.is_archived) {
          files.push(`qqq${String(a.class_name).replace(/\s/g, '')}${a.study_name}.json`);
        }
      }

      for (const studyName of Object.keys(evalsKeys)) {
        files.push(`www_${studyName}.json`);
      }

      for (const gKey of Object.keys(sGroups)) {
        const parts = gKey.split('___');
        if (parts.length === 2) {
          files.push(`ggg${parts[0]}${String(parts[1]).replace(/\s/g, '')}.json`);
        }
      }

      for (const cName of Object.keys(cGroups)) {
        files.push(`${cName}Grupları.json`);
      }

      res.setHeader('Cache-Control', 'no-store, max-age=0');
      return res.status(200).json(files);
    }

    // ----------------------------------------------------
    // 3. /grupListesiGetir?sinif=...&calisma=...
    // ----------------------------------------------------
    if (routeName === 'grupListesiGetir') {
      const rawSinif = req.query.sinif;
      const calisma = req.query.calisma;
      const normSinif = sinifIsmiTemizle(rawSinif);

      if (calisma) {
        const studyGroups = await fb('study_groups') || {};
        for (const g of Object.values(studyGroups)) {
          if (g.study_name === calisma && (g.class_name === rawSinif || sinifIsmiTemizle(g.class_name) === normSinif)) {
            return res.status(200).json(g.groups_data || []);
          }
        }
      }

      const classGroups = await fb('class_groups') || {};
      for (const cg of Object.values(classGroups)) {
        if (cg.class_name === rawSinif || sinifIsmiTemizle(cg.class_name) === normSinif) {
          return res.status(200).json(cg.groups_data || []);
        }
      }

      return res.status(200).json([]);
    }

    // ----------------------------------------------------
    // 4. /api/ogrenciPaneli?sinif=...&schoolNo=...
    // ----------------------------------------------------
    if (routeName === 'ogrenciPaneli') {
      const sinif = req.query.sinif;
      const schoolNo = String(req.query.schoolNo).trim();
      if (!sinif || !schoolNo) return res.status(400).json({ error: 'Missing params' });

      const [studies, assignments, studyGroups] = await Promise.all([
        getCachedStudies(),
        getCachedAssignments(),
        fb('study_groups').then(r => r || {})
      ]);
      const normSinif = sinifIsmiTemizle(sinif);

      const matchedAssignments = Object.values(assignments).filter(a => {
        const matchClass = a.class_name === sinif || sinifIsmiTemizle(a.class_name) === normSinif;
        const st = studies[a.study_name] || Object.values(studies).find(s => s.name === a.study_name);
        const notArchived = !st || !st.is_archived;
        return matchClass && notArchived;
      });

      if (matchedAssignments.length === 0) {
        return res.status(200).json({ assignments: [] });
      }

      // Parallel fetch for study evaluations
      const evalsEntries = await Promise.all(
        matchedAssignments.map(async a => {
          const evals = await fb(`evaluations/${encodeURIComponent(a.study_name)}`) || {};
          return [a.study_name, evals];
        })
      );
      const evalMap = Object.fromEntries(evalsEntries);

      const results = [];
      for (const a of matchedAssignments) {
        const studyEvals = evalMap[a.study_name] || {};
        const ayarlarObj = studyEvals['AYARLAR'] ? (studyEvals['AYARLAR'].answers || studyEvals['AYARLAR']) : {};
        const studentRec = studyEvals[schoolNo] || null;

        // Find my group if it's a group study
        let myGroup = null;
        if (a.method === "Grup") {
          for (const g of Object.values(studyGroups)) {
            if (g.study_name === a.study_name && (g.class_name === a.class_name || sinifIsmiTemizle(g.class_name) === normSinif)) {
              if (Array.isArray(g.groups_data)) {
                const groupIdx = g.groups_data.findIndex(members =>
                  Array.isArray(members) && members.some(m => String(m['Okul Numaranız'] || m['Okul Numarası'] || m['school_no'] || m.no).trim() === schoolNo)
                );
                if (groupIdx !== -1) {
                  myGroup = {
                    groupNo: groupIdx + 1,
                    members: g.groups_data[groupIdx]
                  };
                }
              }
              break;
            }
          }
        }

        const settings = a.settings || {};
        const qqqId = `qqq${String(a.class_name).replace(/\s/g, '')}${a.study_name}`;

        results.push({
          id: qqqId,
          study_id: a.study_id || 0,
          calisma: a.study_name,
          study_name: a.study_name,
          sinif: a.class_name,
          class_name: a.class_name,
          yontem: a.method || 'Grup',
          method: a.method || 'Grup',
          ...settings,
          degerl: Boolean(settings.degerl),
          masterDegerl: Boolean(ayarlarObj.degerlendirmeIzni),
          izin: Boolean(ayarlarObj.izin),
          settings: settings,
          ayarlar: ayarlarObj,
          myRecord: studentRec ? {
            cevaplar: studentRec.answers ? (Array.isArray(studentRec.answers) ? studentRec.answers : (studentRec.answers.cevaplar || [])) : [],
            puanlar: studentRec.scores || {},
            degerlendirme: studentRec.evaluation || {},
            girisSayisi: studentRec.entry_count || 0
          } : null,
          myGroup: myGroup,
          ogrenciKaydi: studentRec ? {
            cevaplar: studentRec.answers ? (Array.isArray(studentRec.answers) ? studentRec.answers : (studentRec.answers.cevaplar || [])) : [],
            puanlar: studentRec.scores || {},
            degerlendirme: studentRec.evaluation || {},
            girisSayisi: studentRec.entry_count || 0
          } : null
        });
      }

      return res.status(200).json({ assignments: results });
    }

    // ----------------------------------------------------
    // 5. /calismaKaydet (POST)
    // ----------------------------------------------------
    if (routeName === 'calismaKaydet') {
      invalidateCache();
      const { calismaIsmi, sorular } = req.body;
      if (!calismaIsmi) return res.status(400).json({ status: 'eksik' });

      if (calismaIsmi.startsWith('qqq')) {
        const assignment = sorular;
        const studyName = assignment.calisma;
        const className = assignment.sinif;
        const key = `${studyName}___${className}`;
        const settings = {
          gorme: Boolean(assignment.gorme),
          aciklamaIzni: Boolean(assignment.aciklamaIzni),
          soruIzni: Boolean(assignment.soruIzni),
          yapma: Boolean(assignment.yapma),
          degerl: Boolean(assignment.degerl),
          sure: Number(assignment.sure) || 0,
          bitis: assignment.bitis || null,
          karisikSoru: Boolean(assignment.karisikSoru),
          odakModu: Boolean(assignment.odakModu)
        };
        const data = {
          id: `qqq${String(className).replace(/\s/g, '')}${studyName}`,
          study_name: studyName,
          class_name: className,
          method: assignment.yontem || 'Grup',
          settings: settings
        };
        const saved = await fb(`assignments/${encodeURIComponent(key)}`, 'PUT', data);
        if (saved === null) return res.status(500).json({ status: 'hata', error: 'Firebase kayit hatasi' });
        return res.status(200).json({ status: 'ok' });
      } else {
        const name = calismaIsmiTemizle(calismaIsmi.replace(/^qwx/, '').replace(/\.json$/, ''));
        if (!name) return res.status(400).json({ status: 'eksik' });
        const data = {
          name,
          content: sorular,
          is_archived: false,
          created_at: new Date().toISOString()
        };
        const saved = await fb(`studies/${encodeURIComponent(name)}`, 'PUT', data);
        if (saved === null) return res.status(500).json({ status: 'hata', error: 'Firebase kayit hatasi' });
        return res.status(200).json({ status: 'ok', name });
      }
    }

    // ----------------------------------------------------
    // 6. /kaydet (POST)
    // ----------------------------------------------------
    if (routeName === 'kaydet') {
      invalidateCache();
      const { dosyaAdi, veri, sinif, gruplar, calisma } = req.body;

      if (sinif && gruplar) {
        if (calisma) {
          const key = `${calisma}___${sinif}`;
          await fb(`study_groups/${encodeURIComponent(key)}`, 'PUT', {
            study_name: calisma,
            class_name: sinif,
            groups_data: gruplar
          });
        } else {
          await fb(`class_groups/${encodeURIComponent(sinif)}`, 'PUT', {
            class_name: sinif,
            groups_data: gruplar
          });
        }
        return res.status(200).json({ status: 'ok', saved: true });
      }

      if (dosyaAdi && veri) {
        if (dosyaAdi.startsWith('www_')) {
          const studyName = dosyaAdi.replace(/^www_/, '').replace(/\.json$/, '').trim();
          const items = Array.isArray(veri) ? veri : [veri];

          for (const item of items) {
            if (item.ogrenciNo === 'AYARLAR') {
              await fb(`evaluations/${encodeURIComponent(studyName)}/AYARLAR`, 'PUT', {
                answers: item
              });
            } else {
              const studentNo = String(item.ogrenciNo).trim();
              const existing = await fb(`evaluations/${encodeURIComponent(studyName)}/${encodeURIComponent(studentNo)}`) || {};

              const updatedRecord = {
                study_name: studyName,
                student_school_no: studentNo,
                student_name: item.adSoyad || existing.student_name || '',
                class_name: item.sinif || existing.class_name || '',
                answers: item.cevaplar !== undefined ? { cevaplar: item.cevaplar } : (existing.answers || { cevaplar: [] }),
                scores: item.puanlar !== undefined ? item.puanlar : (existing.scores || {}),
                evaluation: item.degerlendirme !== undefined ? item.degerlendirme : (existing.evaluation || { bitti: false }),
                entry_count: item.girisSayisi !== undefined ? item.girisSayisi : (existing.entry_count || 0),
                last_updated: new Date().toISOString()
              };

              await fb(`evaluations/${encodeURIComponent(studyName)}/${encodeURIComponent(studentNo)}`, 'PUT', updatedRecord);
            }
          }
          return res.status(200).json({ status: 'ok' });
        }

        if (dosyaAdi.startsWith('qwx')) {
          const name = calismaIsmiTemizle(dosyaAdi.replace(/^qwx/, '').replace(/\.json$/, ''));
          if (!name) return res.status(400).json({ status: 'eksik' });
          const saved = await fb(`studies/${encodeURIComponent(name)}`, 'PUT', {
            name,
            content: veri,
            is_archived: false,
            created_at: new Date().toISOString()
          });
          if (saved === null) return res.status(500).json({ status: 'hata', error: 'Firebase kayit hatasi' });
          return res.status(200).json({ status: 'ok' });
        }

        if (dosyaAdi === 'veritabani.json') {
          const allStudents = [];
          Object.values(veri).forEach(g => { if (Array.isArray(g)) allStudents.push(...g); });
          for (const s of allStudents) {
            const sNo = String(s['Okul Numaranız']).trim();
            await fb(`students/${encodeURIComponent(sNo)}`, 'PUT', {
              school_no: sNo,
              name: s['Adınız Soyadınız'],
              class_name: s['Sınıfınız'],
              phone: s['Telefon numaranız'],
              parent_phone: s['Velinizin telefon numarası'],
              email: s['E-Posta Adresiniz'],
              drive_link: s['Drive Klasörünüzün linki'],
              extra_info: s
            });
          }
          return res.status(200).json({ status: 'ok' });
        }
      }

      return res.status(400).json({ status: 'eksik' });
    }

    // ----------------------------------------------------
    // 7. /puanKaydet (POST)
    // ----------------------------------------------------
    if (routeName === 'puanKaydet') {
      const { dosyaAdi, ogrenciNo, sinif, soruIndex, cevapIndex, puan } = req.body;
      const studyName = dosyaAdi.replace('www_', '').replace(/\.json$/, '').trim();
      const studentNo = String(ogrenciNo).trim();

      const existing = await fb(`evaluations/${encodeURIComponent(studyName)}/${encodeURIComponent(studentNo)}`) || {
        study_name: studyName,
        student_school_no: studentNo,
        class_name: sinif,
        scores: {}
      };

      const scores = existing.scores || {};
      if (!scores[soruIndex]) scores[soruIndex] = [];
      scores[soruIndex][cevapIndex] = parseInt(puan, 10);

      await fb(`evaluations/${encodeURIComponent(studyName)}/${encodeURIComponent(studentNo)}/scores`, 'PUT', scores);
      return res.status(200).json({ status: 'ok' });
    }

    // ----------------------------------------------------
    // 8. /degerlendirmeBitir (POST)
    // ----------------------------------------------------
    if (routeName === 'degerlendirmeBitir') {
      const { dosyaAdi, ogrenciNo, sinif, toplam: bodyToplam, degerlendirildi, puanlar } = req.body;
      const studyName = dosyaAdi.replace('www_', '').replace(/\.json$/, '').trim();
      const studentNo = String(ogrenciNo).trim();

      const existing = await fb(`evaluations/${encodeURIComponent(studyName)}/${encodeURIComponent(studentNo)}`) || {
        study_name: studyName,
        student_school_no: studentNo,
        class_name: sinif
      };

      let toplam = bodyToplam;
      if (typeof toplam === 'undefined' || toplam === null) {
        const scores = puanlar || existing.scores || {};
        toplam = 0;
        Object.values(scores).forEach(arr => {
          if (Array.isArray(arr)) {
            arr.forEach(p => { if (p) toplam += parseInt(p, 10); });
          }
        });
      }

      const evaluation = {
        toplam,
        degerlendirildi: typeof degerlendirildi !== 'undefined' ? degerlendirildi : true,
        bitti: true
      };

      existing.evaluation = evaluation;
      if (puanlar) existing.scores = puanlar;

      await fb(`evaluations/${encodeURIComponent(studyName)}/${encodeURIComponent(studentNo)}`, 'PUT', existing);
      return res.status(200).json({ status: 'ok' });
    }

    // ----------------------------------------------------
    // 9. /degerlendirmeSifirla (ALL)
    // ----------------------------------------------------
    if (routeName === 'degerlendirmeSifirla') {
      const { calisma, dosyaAdi, sinif } = { ...req.query, ...req.body };
      const studyName = (calisma || (dosyaAdi ? dosyaAdi.replace('www_', '') : '')).trim();
      if (!studyName || !sinif) return res.status(400).json({ status: 'eksik_parametre' });

      const evals = await fb(`evaluations/${encodeURIComponent(studyName)}`) || {};
      for (const [sNo, rec] of Object.entries(evals)) {
        if (rec.class_name === sinif || sinifIsmiTemizle(rec.class_name) === sinifIsmiTemizle(sinif)) {
          rec.scores = {};
          rec.evaluation = {};
          await fb(`evaluations/${encodeURIComponent(studyName)}/${encodeURIComponent(sNo)}`, 'PUT', rec);
        }
      }
      return res.status(200).json({ status: 'ok' });
    }

    // ----------------------------------------------------
    // 10. /tumCevaplariTemizle (POST)
    // ----------------------------------------------------
    if (routeName === 'tumCevaplariTemizle') {
      const { calismaIsmi } = req.body;
      const cleanName = calismaIsmi.replace(/^www_/, '').replace(/\.json$/, '').trim();
      await fb(`evaluations/${encodeURIComponent(cleanName)}`, 'DELETE');
      return res.status(200).json({ status: 'ok' });
    }

    // ----------------------------------------------------
    // 11. /calismaSil (POST)
    // ----------------------------------------------------
    if (routeName === 'calismaSil') {
      invalidateCache();
      const { calismaIsmi, dosyaAdi } = req.body;
      const target = (calismaIsmi || dosyaAdi || '').trim();

      if (target.startsWith('qqq')) {
        const cleanSearch = target.replace(/\.json$/, '').toLowerCase();
        const assignments = await fb('assignments') || {};
        for (const [key, a] of Object.entries(assignments)) {
          const c1 = `qqq${a.class_name}${a.study_name}`.replace(/\s/g, '').toLowerCase();
          if (c1 === cleanSearch || cleanSearch.includes(c1)) {
            await fb(`assignments/${encodeURIComponent(key)}`, 'DELETE');
          }
        }
        return res.status(200).json({ status: 'ok' });
      }

      const name = target.replace(/^qwx|^www_/, '').replace(/\.json$/, '').trim();
      // Safety: an empty name would target the whole studies/evaluations nodes
      if (!name) return res.status(400).json({ status: 'eksik' });
      await fb(`studies/${encodeURIComponent(name)}`, 'DELETE');
      await fb(`evaluations/${encodeURIComponent(name)}`, 'DELETE');

      const assignments = await fb('assignments') || {};
      for (const [key, a] of Object.entries(assignments)) {
        if (a.study_name === name) {
          await fb(`assignments/${encodeURIComponent(key)}`, 'DELETE');
        }
      }

      const studyGroups = await fb('study_groups') || {};
      for (const [key, g] of Object.entries(studyGroups)) {
        if (g.study_name === name) {
          await fb(`study_groups/${encodeURIComponent(key)}`, 'DELETE');
        }
      }

      return res.status(200).json({ status: 'ok' });
    }

    // ----------------------------------------------------
    // 12. /arsivle /arsivdenGeriYukle /arsivGuncelle (POST)
    // ----------------------------------------------------
    if (routeName === 'arsivle') {
      invalidateCache();
      const raw = req.body.dosyaIsmi || req.body.calismaIsmi || '';
      const name = String(raw).replace(/^qwx/, '').replace(/\.json$/, '').trim();
      if (!name) return res.status(400).json({ status: 'eksik' });
      await fb(`studies/${encodeURIComponent(name)}/is_archived`, 'PUT', true);
      return res.status(200).json({ status: 'ok' });
    }

    if (routeName === 'arsivdenGeriYukle') {
      invalidateCache();
      const name = req.body.dosyaIsmi ? req.body.dosyaIsmi.replace(/^qwx/, '').replace(/\.json$/, '').trim() : '';
      if (!name) return res.status(400).json({ status: 'eksik' });
      await fb(`studies/${encodeURIComponent(name)}/is_archived`, 'PUT', false);
      return res.status(200).json({ status: 'ok' });
    }

    if (routeName === 'arsivGuncelle') {
      invalidateCache();
      const { dosyaIsmi, durum } = req.body;
      const name = dosyaIsmi ? dosyaIsmi.replace(/^qwx/, '').replace(/\.json$/, '').trim() : '';
      if (!name) return res.status(400).json({ status: 'eksik' });
      await fb(`studies/${encodeURIComponent(name)}/is_archived`, 'PUT', Boolean(durum));
      return res.status(200).json({ status: 'ok' });
    }

    if (routeName === 'arsivListesi') {
      const studies = await fb('studies') || {};
      const list = [];
      for (const s of Object.values(studies)) {
        if (s && typeof s === 'object' && s.name && s.is_archived) list.push(`qwx${s.name}.json`);
      }
      return res.status(200).json(list);
    }

    // ----------------------------------------------------
    // 13. /yonetimDosyaListesi
    // ----------------------------------------------------
    if (routeName === 'yonetimDosyaListesi') {
      const result = [];
      const studies = await fb('studies') || {};
      for (const s of Object.values(studies)) {
        result.push({ dosya_adi: `qwx${s.name}.json`, arsivde: Boolean(s.is_archived) });
        result.push({ dosya_adi: `www_${s.name}.json`, arsivde: false });
      }

      const assignments = await fb('assignments') || {};
      for (const a of Object.values(assignments)) {
        result.push({
          dosya_adi: `qqq${String(a.class_name).replace(/\s/g, '')}${a.study_name}.json`,
          arsivde: false
        });
      }

      const studyGroups = await fb('study_groups') || {};
      for (const g of Object.values(studyGroups)) {
        result.push({
          dosya_adi: `ggg${g.study_name}${String(g.class_name).replace(/\s/g, '')}.json`,
          arsivde: false
        });
      }

      const classGroups = await fb('class_groups') || {};
      for (const cg of Object.values(classGroups)) {
        result.push({
          dosya_adi: `${cg.class_name}Grupları.json`,
          arsivde: false
        });
      }

      result.push({ dosya_adi: 'veritabani.json', arsivde: false });
      return res.status(200).json(result);
    }

    // ----------------------------------------------------
    // 14. /yedekAl & /yedekYukle & /restart
    // ----------------------------------------------------
    if (routeName === 'yedekAl') {
      const wholeDb = await fb('') || {};
      res.setHeader('Content-Disposition', 'attachment; filename="etkinlik_yedek.json"');
      return res.status(200).json(wholeDb);
    }

    if (routeName === 'yedekYukle') {
      if (req.body) {
        await fb('', 'PUT', req.body);
        return res.status(200).json({ status: 'ok' });
      }
      return res.status(400).json({ error: 'Missing body' });
    }

    if (routeName === 'restart') {
      return res.status(200).json({ status: 'ok', message: 'Vercel serverless platform is active.' });
    }

    // Default fallback
    return res.status(404).json({ error: 'Endpoint not found', route: routeName });

  } catch (err) {
    console.error('Act API Server Error:', err);
    return res.status(500).json({ error: err.message });
  }
}
