/**
 * Parses user-provided streaming links into responsive, secure embed URLs.
 * Enforces strict hostname allowlisting and blocks untrusted iframe fallback targets.
 */

const ALLOWED_STREAM_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'youtube-nocookie.com',
  'www.youtube-nocookie.com',
  'youtu.be',
  'tiktok.com',
  'www.tiktok.com',
  'vm.tiktok.com',
  'twitch.tv',
  'www.twitch.tv',
  'player.twitch.tv',
  'facebook.com',
  'www.facebook.com',
  'fb.watch',
  'vimeo.com',
  'player.vimeo.com',
]);

function parseAllowedHttpsUrl(raw: string): URL | null {
  try {
    const withProto = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    const parsed = new URL(withProto.replace(/^http:\/\//i, 'https://'));
    if (parsed.protocol !== 'https:') return null;
    if (!ALLOWED_STREAM_HOSTS.has(parsed.hostname.toLowerCase())) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function parseStreamEmbedUrl(rawUrl: string): {
  embedUrl: string;
  source: 'youtube' | 'tiktok' | 'twitch' | 'facebook' | 'vimeo' | 'webrtc' | 'custom';
  videoId?: string;
  isChannelLive?: boolean;
} {
  if (!rawUrl || typeof rawUrl !== 'string') {
    return { embedUrl: '', source: 'custom' };
  }

  const trimmed = rawUrl.trim();
  const lower = trimmed.toLowerCase();

  // Bloqueo estricto contra inyecciones javascript:, data:, vbscript:, blob:
  if (
    lower.startsWith('javascript:') ||
    lower.startsWith('data:') ||
    lower.startsWith('vbscript:') ||
    lower.startsWith('blob:') ||
    lower.startsWith('file:') ||
    lower.includes('<script')
  ) {
    return { embedUrl: '', source: 'custom' };
  }

  // WebRTC direct indicator
  if (trimmed.startsWith('webrtc://') || trimmed === 'webrtc_direct') {
    return { embedUrl: 'webrtc_direct', source: 'webrtc' };
  }

  // Bare 11-character YouTube video ID
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) {
    return {
      embedUrl: `https://www.youtube-nocookie.com/embed/${trimmed}?autoplay=1&rel=0&modestbranding=1`,
      source: 'youtube',
      videoId: trimmed,
    };
  }

  const parsed = parseAllowedHttpsUrl(trimmed);
  if (!parsed) {
    return { embedUrl: '', source: 'custom' };
  }

  const host = parsed.hostname.toLowerCase();
  const fullUrl = parsed.toString();

  // YouTube & youtu.be
  if (
    host === 'youtube.com' ||
    host === 'www.youtube.com' ||
    host === 'm.youtube.com' ||
    host === 'youtube-nocookie.com' ||
    host === 'www.youtube-nocookie.com' ||
    host === 'youtu.be'
  ) {
    const ytVideoMatch = fullUrl.match(
      /(?:youtube\.com\/(?:watch\?.*v=|embed\/|live\/)|youtu\.be\/|youtube-nocookie\.com\/embed\/)([a-zA-Z0-9_-]{11})/
    );
    if (ytVideoMatch?.[1]) {
      const videoId = ytVideoMatch[1];
      return {
        embedUrl: `https://www.youtube-nocookie.com/embed/${videoId}?autoplay=1&rel=0&modestbranding=1`,
        source: 'youtube',
        videoId,
      };
    }

    if (parsed.pathname.toLowerCase().includes('/@al-hadiqainvest')) {
      return {
        embedUrl: `https://www.youtube-nocookie.com/embed/live_stream?channel=UC_AL_HADIQA_INVEST&autoplay=1&rel=0`,
        source: 'youtube',
        isChannelLive: true,
      };
    }

    const ytChannelMatch = parsed.pathname.match(/^\/(?:channel\/|c\/|@)([a-zA-Z0-9_.-]+)/);
    if (ytChannelMatch?.[1]) {
      return {
        embedUrl: `https://www.youtube-nocookie.com/embed/live_stream?channel=${encodeURIComponent(ytChannelMatch[1])}&autoplay=1&rel=0`,
        source: 'youtube',
        isChannelLive: true,
      };
    }

    return { embedUrl: '', source: 'youtube' };
  }

  // TikTok
  if (host === 'tiktok.com' || host === 'www.tiktok.com' || host === 'vm.tiktok.com') {
    const tiktokVideoMatch = parsed.pathname.match(/^\/@[^/]+\/video\/(\d+)/i);
    if (tiktokVideoMatch?.[1]) {
      const videoId = tiktokVideoMatch[1];
      return {
        embedUrl: `https://www.tiktok.com/embed/v2/${videoId}`,
        source: 'tiktok',
        videoId,
      };
    }

    const handleMatch = parsed.pathname.match(/^\/(@[a-zA-Z0-9._-]+)/);
    if (handleMatch?.[1]) {
      return {
        embedUrl: `https://www.tiktok.com/${encodeURIComponent(handleMatch[1]).replace(/^%40/, '@')}/live`,
        source: 'tiktok',
        isChannelLive: true,
      };
    }

    return { embedUrl: '', source: 'tiktok' };
  }

  // Twitch
  if (host === 'twitch.tv' || host === 'www.twitch.tv' || host === 'player.twitch.tv') {
    const channelParam = parsed.searchParams.get('channel');
    const pathMatch = parsed.pathname.match(/^\/([a-zA-Z0-9_]+)/);
    const channel = channelParam || pathMatch?.[1];
    if (channel && /^[a-zA-Z0-9_]+$/.test(channel)) {
      const parentHost =
        typeof window !== 'undefined' && /^[a-zA-Z0-9.-]+$/.test(window.location.hostname)
          ? window.location.hostname
          : 'localhost';
      return {
        embedUrl: `https://player.twitch.tv/?channel=${encodeURIComponent(channel)}&parent=${encodeURIComponent(parentHost)}&parent=localhost&autoplay=true`,
        source: 'twitch',
      };
    }
    return { embedUrl: '', source: 'twitch' };
  }

  // Facebook Live / Video
  if (host === 'facebook.com' || host === 'www.facebook.com' || host === 'fb.watch') {
    return {
      embedUrl: `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(fullUrl)}&show_text=false&autoplay=true`,
      source: 'facebook',
    };
  }

  // Vimeo
  if (host === 'vimeo.com' || host === 'player.vimeo.com') {
    const vimeoMatch = parsed.pathname.match(/\/(?:video\/)?(\d+)/);
    if (vimeoMatch?.[1]) {
      return {
        embedUrl: `https://player.vimeo.com/video/${vimeoMatch[1]}?autoplay=1`,
        source: 'vimeo',
      };
    }
  }

  return { embedUrl: '', source: 'custom' };
}
