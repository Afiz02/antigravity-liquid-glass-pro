#!/usr/bin/env node
/**
 * Antigravity Liquid Glass Pro — Theme Patcher (100% Offline, Zero Dependencies)
 * Commands:
 *   node theme-patcher.cjs install [custom-app.asar-path]
 *   node theme-patcher.cjs restore [custom-app.asar-path]
 *   node theme-patcher.cjs status  [custom-app.asar-path]
 */
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const vm = require('vm');
const { execFileSync } = require('child_process');

const BEGIN_MARK = '// === BEGIN AGY LIQUID GLASS PRO ===';
const END_MARK = '// === END AGY LIQUID GLASS PRO ===';
const LEGACY_MARKS = [
  ['// === BEGIN AGY LIQUID GLASS STUDIO ===', '// === END AGY LIQUID GLASS STUDIO ===']
];
const FUSE_SENTINEL = Buffer.from('dL7pKGdnNz796PbbjQWNKmHXBZaB9tsX', 'utf8');

function sha256(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function resolveAsarPath(customArg) {
  const candidates = [];
  if (customArg) {
    candidates.push(
      customArg,
      path.join(customArg, 'resources', 'app.asar'),
      path.join(customArg, 'Contents', 'Resources', 'app.asar')
    );
  }
  if (process.env.ANTIGRAVITY_ASAR) candidates.push(process.env.ANTIGRAVITY_ASAR);

  if (process.platform === 'win32') {
    const localApp = process.env.LOCALAPPDATA || '';
    const progFiles = process.env.ProgramFiles || 'C:\\Program Files';
    candidates.push(
      path.join(localApp, 'Programs', 'antigravity', 'resources', 'app.asar'),
      path.join(localApp, 'Programs', 'Antigravity', 'resources', 'app.asar'),
      path.join(progFiles, 'Antigravity', 'resources', 'app.asar'),
      path.join(progFiles, 'antigravity', 'resources', 'app.asar')
    );
  } else if (process.platform === 'darwin') {
    candidates.push(
      '/Applications/Antigravity.app/Contents/Resources/app.asar',
      path.join(process.env.HOME || '', 'Applications/Antigravity.app/Contents/Resources/app.asar')
    );
  } else {
    candidates.push(
      '/opt/Antigravity/resources/app.asar',
      '/opt/antigravity/resources/app.asar',
      '/usr/lib/antigravity/resources/app.asar'
    );
  }

  for (const p of candidates) {
    if (p && fs.existsSync(p) && fs.statSync(p).isFile()) return path.resolve(p);
  }
  throw new Error(
    'File app.asar Antigravity tidak ditemukan otomatis.\n' +
    'Jalankan dengan path manual: node theme-patcher.cjs install "C:\\Path\\Ke\\app.asar"'
  );
}

function isAntigravityRunning() {
  if (process.env.AGY_SKIP_PROC_CHECK === '1') return false;
  if (process.platform === 'win32') {
    try {
      const out = execFileSync('tasklist', ['/FI', 'IMAGENAME eq Antigravity.exe', '/NH'], {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore']
      });
      return /Antigravity\.exe/i.test(out);
    } catch {
      return false;
    }
  }
  return false;
}

function checkAsarIntegrityFuse(asarPath) {
  const resDir = path.dirname(asarPath);
  const rootDir = path.dirname(resDir);
  const exeCandidates = [
    path.join(rootDir, 'Antigravity.exe'),
    path.join(rootDir, 'antigravity'),
    path.join(rootDir, 'MacOS', 'Electron')
  ];
  const exePath = exeCandidates.find((p) => fs.existsSync(p) && fs.statSync(p).isFile());
  if (!exePath) return 'unknown';

  const fd = fs.openSync(exePath, 'r');
  try {
    const stat = fs.fstatSync(fd);
    const CHUNK = 4 * 1024 * 1024;
    const OVERLAP = 512;
    const buf = Buffer.allocUnsafe(Math.min(CHUNK, stat.size));
    let pos = 0;
    let seenOff = false;

    while (pos < stat.size) {
      const bytesRead = fs.readSync(fd, buf, 0, Math.min(buf.length, stat.size - pos), pos);
      if (bytesRead <= 0) break;
      const slice = buf.subarray(0, bytesRead);
      let idx = 0;
      while ((idx = slice.indexOf(FUSE_SENTINEL, idx)) !== -1) {
        const w = idx + FUSE_SENTINEL.length;
        if (w + 6 < slice.length) {
          const version = slice[w];
          const count = slice[w + 1];
          if (version === 1 && count > 4 && w + 2 + count <= slice.length) {
            const fuseChar = String.fromCharCode(slice[w + 2 + 4]);
            if (fuseChar === '1') return 'on';
            if (fuseChar === '0') seenOff = true;
          }
        }
        idx += FUSE_SENTINEL.length;
      }
      if (pos + bytesRead >= stat.size) break;
      pos += Math.max(1, bytesRead - OVERLAP);
    }
    return seenOff ? 'off' : 'unknown';
  } finally {
    fs.closeSync(fd);
  }
}

function parseAsar(buf) {
  if (buf.length < 16 || buf.readUInt32LE(0) !== 4) {
    throw new Error('Format header ASAR tidak valid.');
  }
  const headerPickleSize = buf.readUInt32LE(4);
  const dataStart = 8 + headerPickleSize;
  const jsonLen = buf.readUInt32LE(12);
  if (16 + jsonLen > dataStart || dataStart > buf.length) {
    throw new Error('Ukuran header ASAR korup atau di luar batas.');
  }
  const header = JSON.parse(buf.subarray(16, 16 + jsonLen).toString('utf8'));
  return { buf, header, dataStart };
}

function readAsarFile(parsed, relPath) {
  const parts = relPath.split('/').filter(Boolean);
  let cur = parsed.header;
  for (const part of parts) {
    if (!cur.files || !cur.files[part]) return null;
    cur = cur.files[part];
  }
  if (cur.offset === undefined || cur.size === undefined) return null;
  const start = parsed.dataStart + Number(cur.offset);
  return parsed.buf.subarray(start, start + cur.size);
}

function repackAsar(parsed, replacements) {
  const newHeader = JSON.parse(JSON.stringify(parsed.header));
  const chunks = [];
  let nextOffset = 0;

  function walk(node, prefix) {
    if (!node || !node.files) return;
    for (const [name, entry] of Object.entries(node.files)) {
      const rel = prefix ? `${prefix}/${name}` : name;
      if (entry.files) {
        walk(entry, rel);
      } else if (entry.unpacked || entry.link) {
        continue;
      } else if (entry.offset !== undefined && entry.size !== undefined) {
        const oldStart = parsed.dataStart + Number(entry.offset);
        const data = replacements.has(rel)
          ? replacements.get(rel)
          : parsed.buf.subarray(oldStart, oldStart + entry.size);

        entry.offset = String(nextOffset);
        entry.size = data.length;

        const blockSize = (entry.integrity && entry.integrity.blockSize) || 4194304;
        const blocks = [];
        for (let i = 0; i < data.length; i += blockSize) {
          blocks.push(sha256(data.subarray(i, Math.min(i + blockSize, data.length))));
        }
        entry.integrity = { algorithm: 'SHA256', hash: sha256(data), blockSize, blocks };

        chunks.push(data);
        nextOffset += data.length;
      }
    }
  }

  walk(newHeader, '');

  const jsonBuf = Buffer.from(JSON.stringify(newHeader), 'utf8');
  const padded = Math.ceil((4 + jsonBuf.length) / 4) * 4;
  const headerPickle = Buffer.alloc(4 + padded, 0);
  headerPickle.writeUInt32LE(padded, 0);
  headerPickle.writeUInt32LE(jsonBuf.length, 4);
  jsonBuf.copy(headerPickle, 8);

  const sizePickle = Buffer.alloc(8, 0);
  sizePickle.writeUInt32LE(4, 0);
  sizePickle.writeUInt32LE(headerPickle.length, 4);

  const outBuf = Buffer.concat([sizePickle, headerPickle, ...chunks]);
  verifyAsar(outBuf);
  return outBuf;
}

function verifyAsar(buf) {
  const parsed = parseAsar(buf);
  function check(node, prefix) {
    if (!node || !node.files) return;
    for (const [name, entry] of Object.entries(node.files)) {
      const rel = prefix ? `${prefix}/${name}` : name;
      if (entry.files) {
        check(entry, rel);
      } else if (entry.unpacked || entry.link) {
        continue;
      } else {
        const start = parsed.dataStart + Number(entry.offset);
        const end = start + entry.size;
        if (start < parsed.dataStart || end > buf.length) {
          throw new Error(`Verifikasi gagal: batas offset ${rel} tidak valid.`);
        }
        const slice = buf.subarray(start, end);
        if (entry.integrity) {
          if (sha256(slice) !== entry.integrity.hash) {
            throw new Error(`Verifikasi gagal: hash SHA-256 ${rel} tidak cocok.`);
          }
          const bs = entry.integrity.blockSize || 4194304;
          const expectedBlocks = slice.length === 0 ? 0 : Math.ceil(slice.length / bs);
          if (entry.integrity.blocks.length !== expectedBlocks) {
            throw new Error(`Verifikasi gagal: jumlah blok ${rel} tidak cocok.`);
          }
        }
      }
    }
  }
  check(parsed.header, '');
}

function stripBlock(source, startMark, endMark) {
  const sIdx = source.indexOf(startMark);
  if (sIdx === -1) return source;
  const eIdx = source.indexOf(endMark, sIdx);
  if (eIdx === -1) throw new Error('Marker tema terdeteksi tidak lengkap di preload.js. Gunakan restore.');
  return source.slice(0, sIdx).trimEnd() + '\n' + source.slice(eIdx + endMark.length).trimStart();
}

function stripAllInjectedBlocks(source) {
  let out = stripBlock(source, BEGIN_MARK, END_MARK);
  for (const [b, e] of LEGACY_MARKS) {
    out = stripBlock(out, b, e);
  }
  return out;
}

function buildPayload() {
  const files = ['liquid-glass-engine.js', 'liquid-glass-themes.js', 'liquid-glass-ui.js'];
  const parts = files.map((f) => {
    const full = path.join(__dirname, f);
    if (!fs.existsSync(full)) {
      throw new Error(`File ${f} tidak ditemukan di folder yang sama.`);
    }
    return fs.readFileSync(full, 'utf8');
  });

  const combined = `\n\n${BEGIN_MARK}\n${parts.join('\n\n')}\n${END_MARK}\n`;
  new vm.Script(combined, { filename: 'agy-liquid-glass-pro.js' });
  return combined;
}

function getBackupPaths(asarPath) {
  return {
    backup: `${asarPath}.liquid-glass-pro.backup`,
    receipt: `${asarPath}.liquid-glass-pro.json`,
    tmp: `${asarPath}.liquid-glass-pro.tmp`
  };
}

function cmdStatus(asarPath) {
  const { backup, receipt } = getBackupPaths(asarPath);
  const parsed = parseAsar(fs.readFileSync(asarPath));
  const preloadBuf = readAsarFile(parsed, 'dist/preload.js');
  const isInstalled = preloadBuf ? preloadBuf.toString('utf8').includes(BEGIN_MARK) : false;
  const fuse = checkAsarIntegrityFuse(asarPath);

  console.log('Target ASAR :', asarPath);
  console.log('Fuse ASAR   :', fuse);
  console.log('Status Tema :', isInstalled ? 'TERPASANG (Liquid Glass Pro Aktif)' : 'BELUM TERPASANG');
  console.log('File Backup :', fs.existsSync(backup) ? 'Tersedia' : 'Tidak ada');
  if (fs.existsSync(receipt)) {
    const r = JSON.parse(fs.readFileSync(receipt, 'utf8'));
    console.log('Dipasang    :', r.installedAt);
  }
}

function cmdInstall(asarPath) {
  if (isAntigravityRunning()) {
    throw new Error('Tutup aplikasi Antigravity terlebih dahulu sebelum memasang tema!');
  }

  const fuse = checkAsarIntegrityFuse(asarPath);
  if (fuse === 'on') {
    throw new Error('Build Antigravity ini mengunci fuse EnableEmbeddedAsarIntegrityValidation. Patching dibatalkan.');
  }

  const { backup, receipt, tmp } = getBackupPaths(asarPath);
  const currentBuf = fs.readFileSync(asarPath);
  const currentSha = sha256(currentBuf);
  const parsed = parseAsar(currentBuf);

  const pkgBuf = readAsarFile(parsed, 'package.json');
  if (!pkgBuf) throw new Error('package.json tidak ditemukan di dalam app.asar.');
  const pkg = JSON.parse(pkgBuf.toString('utf8'));
  if (!/antigravity/i.test(String(pkg.productName || pkg.name || ''))) {
    throw new Error(`Target app.asar bukan milik Antigravity (terdeteksi: ${pkg.productName || pkg.name}).`);
  }

  const preloadBuf = readAsarFile(parsed, 'dist/preload.js');
  if (!preloadBuf) throw new Error('dist/preload.js tidak ditemukan di dalam app.asar.');

  const preloadStr = preloadBuf.toString('utf8');
  const alreadyInjected = preloadStr.includes(BEGIN_MARK);

  let originalSha = currentSha;
  if (!alreadyInjected) {
    if (fs.existsSync(backup)) {
      fs.renameSync(backup, `${backup}.${Date.now()}`);
    }
    fs.writeFileSync(backup, currentBuf, { flag: 'wx' });
  } else if (fs.existsSync(backup)) {
    originalSha = sha256(fs.readFileSync(backup));
  } else {
    throw new Error('Tema sudah terpasang tapi file backup asli tidak ditemukan.');
  }

  const cleanPreload = stripAllInjectedBlocks(preloadStr);
  const payload = buildPayload();
  const patchedPreload = cleanPreload + payload;
  new vm.Script(patchedPreload, { filename: 'dist/preload.js' });

  const repacked = repackAsar(parsed, new Map([
    ['dist/preload.js', Buffer.from(patchedPreload, 'utf8')]
  ]));

  fs.writeFileSync(tmp, repacked);
  fs.renameSync(tmp, asarPath);

  fs.writeFileSync(receipt, JSON.stringify({
    appVersion: pkg.version || 'unknown',
    originalSha,
    patchedSha: sha256(repacked),
    installedAt: new Date().toISOString()
  }, null, 2));

  console.log(alreadyInjected
    ? 'Berhasil memperbarui Liquid Glass Pro di Antigravity!'
    : 'Berhasil memasang Liquid Glass Pro ke Antigravity!');
  console.log('Backup asli tersimpan aman di:', backup);
}

function cmdRestore(asarPath) {
  if (isAntigravityRunning()) {
    throw new Error('Tutup aplikasi Antigravity terlebih dahulu sebelum merestore tema!');
  }

  const { backup, receipt, tmp } = getBackupPaths(asarPath);
  if (!fs.existsSync(backup)) {
    throw new Error('File backup tidak ditemukan. Antigravity mungkin sudah dalam kondisi standar.');
  }

  const backupBuf = fs.readFileSync(backup);
  verifyAsar(backupBuf);

  if (fs.existsSync(receipt)) {
    const r = JSON.parse(fs.readFileSync(receipt, 'utf8'));
    if (r.originalSha && sha256(backupBuf) !== r.originalSha) {
      throw new Error('Hash file backup tidak cocok dengan catatan receipt! Restore dibatalkan.');
    }
    const currentSha = sha256(fs.readFileSync(asarPath));
    if (r.patchedSha && currentSha !== r.patchedSha) {
      throw new Error(
        'app.asar saat ini sudah berubah (kemungkinan karena update resmi Antigravity).\n' +
        'Restore lama dibatalkan agar tidak menimpa versi aplikasi yang lebih baru.'
      );
    }
  }

  fs.writeFileSync(tmp, backupBuf);
  fs.renameSync(tmp, asarPath);
  fs.unlinkSync(backup);
  if (fs.existsSync(receipt)) fs.unlinkSync(receipt);

  console.log('Berhasil mengembalikan Antigravity 100% ke tampilan asli bawaan!');
}

function main() {
  const action = (process.argv[2] || 'status').toLowerCase();
  const customPath = process.argv[3];
  try {
    const asarPath = resolveAsarPath(customPath);
    if (action === 'install') cmdInstall(asarPath);
    else if (action === 'restore' || action === 'uninstall') cmdRestore(asarPath);
    else if (action === 'status') cmdStatus(asarPath);
    else throw new Error(`Perintah tidak dikenal: ${action}. Gunakan: install | restore | status`);
  } catch (err) {
    console.error('[GAGAL]', err.message || err);
    process.exit(1);
  }
}

main();
