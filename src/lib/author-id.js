'use strict';

/**
 * Extract Twitter account id from a tweet author object.
 * Official archive following.js only has accountId; tweet payloads often omit id
 * but include it in profileBannerUrl: .../profile_banners/{accountId}/...
 */
function extractAuthorId(author) {
  if (!author || typeof author !== 'object') return null;
  for (const key of ['id', 'id_str', 'rest_id', 'restId', 'userId', 'user_id']) {
    if (author[key] != null && String(author[key]).trim()) return String(author[key]).trim();
  }
  const banner = String(author.profileBannerUrl || author.profile_banner_url || '');
  const m = banner.match(/\/profile_banners\/(\d+)\b/);
  return m ? m[1] : null;
}

function extractAuthorIdFromDetailsJson(detailsJson) {
  if (!detailsJson) return null;
  try {
    const rec = typeof detailsJson === 'string' ? JSON.parse(detailsJson) : detailsJson;
    return extractAuthorId(rec && rec.author);
  } catch {
    return null;
  }
}

function extractProfileImageUrl(author) {
  if (!author || typeof author !== 'object') return null;
  for (const key of ['profileImageUrl', 'profile_image_url', 'profileImageURL', 'avatar']) {
    const value = author[key];
    if (typeof value === 'string' && /^https?:\/\//i.test(value.trim())) return value.trim();
  }
  return null;
}

module.exports = {
  extractAuthorId,
  extractAuthorIdFromDetailsJson,
  extractProfileImageUrl,
};
