function resolveTargetJid(preview, selfJid, contactJid) {
  return preview ? selfJid : contactJid;
}

module.exports = resolveTargetJid;
