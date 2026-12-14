export const COMMENT_MAX = 1000;
export const COUNTER_FROM = 900;

export function commentLength(text) {
  return Array.from(text.trim()).length;
}

export function validateComment(text) {
  const length = commentLength(text);
  if (length === 0) return 'Write a comment';
  if (length > COMMENT_MAX) return 'Comments can be up to 1,000 characters';
  return '';
}