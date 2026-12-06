/** Round avatar: the uploaded image, or the first letter of the name. */
export const avatarUrl = (key: string) => `/api/v1/avatars/${key}`;

export function Avatar({ name, avatarKey, size = 32 }: { name: string; avatarKey?: string | null; size?: number }) {
  const style = { width: size, height: size, fontSize: size * 0.45 };
  return avatarKey ? (
    <img className="avatar" src={avatarUrl(avatarKey)} alt="" width={size} height={size} style={style} />
  ) : (
    <span className="avatar" style={style} aria-hidden="true">{[...name.trim()][0]?.toUpperCase() ?? '?'}</span>
  );
}
