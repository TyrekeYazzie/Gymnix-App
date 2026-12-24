// Public pages served from site/ (see site/README.md for how they're published).
export const SITE_URL = 'https://tyrekeyazzie.github.io/gymnix-site';
export const PRIVACY_URL = `${SITE_URL}/privacy.html`;
export const TERMS_URL = `${SITE_URL}/terms.html`;
// Reset emails link here (https, so mail apps open it); the page hands the
// code to the app. Must be on Supabase's Redirect URLs allow-list.
export const PASSWORD_RESET_URL = `${SITE_URL}/reset-password.html`;
// Where the sign-up confirmation email's link ends up. Same allow-list rule.
export const EMAIL_CONFIRMED_URL = `${SITE_URL}/email-confirmed.html`;
// Where the calorie estimates come from (App Store Guideline 1.4.1).
export const CALORIE_FORMULA_URL = 'https://pubmed.ncbi.nlm.nih.gov/2305711/';
export const CARDIO_CALORIES_URL = 'https://pacompendium.com/';
export const SUPPORT_EMAIL = 'gymnixsupport@gmail.com';
