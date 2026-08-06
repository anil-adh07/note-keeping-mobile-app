// Simple password hashing for note protection. Uses a basic approach suitable
// for local storage on mobile devices. For highly sensitive data, consider more
// robust encryption libraries.

const hashPassword = (password: string): string => {
  let hash = 0;
  for (let i = 0; i < password.length; i++) {
    const char = password.charCodeAt(i);
    hash = (hash << 5) - hash + char;
    hash = hash & hash; // Convert to 32-bit integer
  }
  return `hash_${Math.abs(hash).toString(16)}`;
};

export const verifyPassword = (inputPassword: string, storedHash: string): boolean => {
  return hashPassword(inputPassword) === storedHash;
};

export const createPasswordHash = (password: string): string => {
  return hashPassword(password);
};
