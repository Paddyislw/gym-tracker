const yt = (q: string) => "https://www.youtube.com/results?search_query=" + encodeURIComponent(q);

const Icon = () => (
  <svg width="22" height="16" viewBox="0 0 22 16" aria-hidden="true">
    <rect width="22" height="16" rx="4" fill="#e24a3b" />
    <path d="M9 4.5v7l6-3.5z" fill="#fff" />
  </svg>
);

/** Form video link: a known video when the plan has one, otherwise a YouTube search. */
export function YouTubeButton({ video, query }: { video?: string; query: string }) {
  if (video) {
    const href = video.startsWith("http") ? video : "https://www.youtube.com/shorts/" + video;
    return (
      <a className="ytb" href={href} target="_blank" rel="noopener" aria-label="Watch form video on YouTube">
        <Icon />
        <span>Form video</span>
      </a>
    );
  }
  return (
    <a className="ytb" href={yt(query)} target="_blank" rel="noopener" aria-label="Search form videos on YouTube">
      <Icon />
      <span>Find video</span>
    </a>
  );
}
