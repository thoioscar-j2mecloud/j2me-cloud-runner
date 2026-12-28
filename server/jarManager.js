const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const AdmZip = require('adm-zip');

class JarManager {
  constructor(dataDir) {
    this.jarsDir = path.join(dataDir, 'jars');
    this.indexPath = path.join(this.jarsDir, 'index.json');
    fs.mkdirSync(this.jarsDir, { recursive: true });
    this.jars = this._loadIndex();
  }

  _loadIndex() {
    try {
      if (fs.existsSync(this.indexPath)) {
        const raw = fs.readFileSync(this.indexPath, 'utf8');
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          return parsed.filter((j) => j && j.id && fs.existsSync(this.getJarFilePath(j.id)));
        }
      }
    } catch (err) {
      console.error('[JarManager] Failed to load index:', err.message);
    }
    return [];
  }

  _saveIndex() {
    fs.writeFileSync(this.indexPath, JSON.stringify(this.jars, null, 2), 'utf8');
  }

  getJarFilePath(id) {
    return path.join(this.jarsDir, `${id}.jar`);
  }

  listJars() {
    return this.jars.map((j) => ({ ...j }));
  }

  getJar(id) {
    const found = this.jars.find((j) => j.id === id);
    return found ? { ...found } : null;
  }

  _parseManifest(text) {
    const normalized = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    const rawLines = normalized.split('\n');
    const unfolded = [];
    for (const line of rawLines) {
      if (line.startsWith(' ') && unfolded.length > 0) {
        unfolded[unfolded.length - 1] += line.slice(1);
      } else if (line.trim().length > 0) {
        unfolded.push(line);
      }
    }
    const props = {};
    for (const line of unfolded) {
      const idx = line.indexOf(':');
      if (idx > 0) {
        const k = line.slice(0, idx).trim();
        const v = line.slice(idx + 1).trim();
        props[k] = v;
      }
    }
    return props;
  }

  _inspectJar(jarFilePath, originalName) {
    const zip = new AdmZip(jarFilePath);
    const manifestEntry = zip.getEntry('META-INF/MANIFEST.MF');
    if (!manifestEntry) {
      throw new Error('File không phải J2ME JAR hợp lệ (thiếu META-INF/MANIFEST.MF)');
    }

    const manifestText = manifestEntry.getData().toString('utf8');
    const props = this._parseManifest(manifestText);

    const midlet1 = props['MIDlet-1'] || '';
    const parts = midlet1.split(',').map((s) => s.trim());
    const midletName = props['MIDlet-Name'] || parts[0] || path.basename(originalName, '.jar');
    const midletVendor = props['MIDlet-Vendor'] || 'Unknown';
    const midletVersion = props['MIDlet-Version'] || '1.0';
    const midletClass = parts[2] || '';
    const iconRaw = (parts[1] || props['MIDlet-Icon'] || '').replace(/^\/+/, '');

    let iconDataUrl = '';
    if (iconRaw) {
      const iconEntry = zip.getEntry(iconRaw) || zip.getEntries().find(
        (e) => e.entryName.toLowerCase() === iconRaw.toLowerCase()
      );
      if (iconEntry) {
        const ext = path.extname(iconEntry.entryName).toLowerCase();
        const mime = ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg'
          : ext === '.gif' ? 'image/gif'
          : 'image/png';
        iconDataUrl = `data:${mime};base64,${iconEntry.getData().toString('base64')}`;
      }
    }

    const stat = fs.statSync(jarFilePath);
    return {
      originalName,
      size: stat.size,
      midletName,
      midletVendor,
      midletVersion,
      midletClass,
      iconDataUrl,
      microEditionProfile: props['MicroEdition-Profile'] || '',
      microEditionConfig: props['MicroEdition-Configuration'] || '',
    };
  }

  _registerJarFile(sourcePath, originalName, moveSource) {
    const id = `jar_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`;
    const destPath = this.getJarFilePath(id);
    try {
      if (moveSource) {
        try {
          fs.renameSync(sourcePath, destPath);
        } catch (err) {
          fs.copyFileSync(sourcePath, destPath);
          fs.unlinkSync(sourcePath);
        }
      } else {
        fs.copyFileSync(sourcePath, destPath);
      }

      const meta = this._inspectJar(destPath, originalName);
      const record = {
        id,
        ...meta,
        addedAt: new Date().toISOString(),
      };
      this.jars.unshift(record);
      this._saveIndex();
      return { ...record };
    } catch (err) {
      if (fs.existsSync(destPath)) {
        try { fs.unlinkSync(destPath); } catch (_) {}
      }
      if (moveSource && fs.existsSync(sourcePath)) {
        try { fs.unlinkSync(sourcePath); } catch (_) {}
      }
      throw err;
    }
  }

  saveUploadedJar(tempFilePath, originalName) {
    const cleanName = path.basename(originalName || 'game.jar');
    return this._registerJarFile(tempFilePath, cleanName, true);
  }

  importLocalJar(absFilePath) {
    if (!absFilePath || typeof absFilePath !== 'string') {
      throw new Error('Thiếu đường dẫn file .jar');
    }
    const resolved = path.resolve(absFilePath.trim());
    if (!fs.existsSync(resolved)) {
      throw new Error(`Không tìm thấy file: ${resolved}`);
    }
    const stat = fs.statSync(resolved);
    if (!stat.isFile()) {
      throw new Error(`Đường dẫn không phải file: ${resolved}`);
    }
    if (path.extname(resolved).toLowerCase() !== '.jar') {
      throw new Error('Chỉ hỗ trợ file đuôi .jar');
    }
    return this._registerJarFile(resolved, path.basename(resolved), false);
  }

  deleteJar(id) {
    const idx = this.jars.findIndex((j) => j.id === id);
    if (idx === -1) {
      return false;
    }
    this.jars.splice(idx, 1);
    this._saveIndex();
    const fp = this.getJarFilePath(id);
    if (fs.existsSync(fp)) {
      try { fs.unlinkSync(fp); } catch (_) {}
    }
    return true;
  }
}

module.exports = JarManager;
