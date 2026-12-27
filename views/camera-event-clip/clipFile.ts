export function clipFile(path: string, status: number, contentType = '') {
  if (
    !(status >= 200 && status < 300) ||
    /^(text\/|application\/json)/i.test(contentType)
  ) {
    throw new Error('Invalid clip response');
  }

  // @lunarr/vlc-player 1.0.5 calls VLCMedia.mediaWithPath for local
  // sources on iOS. Share needs a URL, but VLC needs the decoded path.
  const localPath = path.startsWith('file://')
    ? decodeURIComponent(path.slice(7))
    : path;
  if (!localPath.startsWith('/')) {
    throw new Error('Invalid clip path');
  }
  return {
    path: localPath,
    uri: `file://${localPath.split('/').map(encodeURIComponent).join('/')}`,
  };
}
