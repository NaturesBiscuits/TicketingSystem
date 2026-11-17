// Match the Email OTP length configured in the Supabase project.
export const EMAIL_CODE_LENGTH = 8;
export const EMAIL_CODE_PATTERN = `[0-9]{${EMAIL_CODE_LENGTH}}`;
export const EMAIL_CODE_REGEX = new RegExp(`^${EMAIL_CODE_PATTERN}$`);
