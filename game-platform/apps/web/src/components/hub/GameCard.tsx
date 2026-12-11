'use client';
import Link from 'next/link';
import type { CSSProperties } from 'react';
import { GameIcon, gameColor } from '@/components/GameIcon';
import type { GameInfo } from '@/lib/api';
import { pushRecent } from '@/lib/recent-games';

interface Props {
  game: GameInfo;
  tables?: number;
  quickBusy?: boolean;
  onQuickPlay: (code: string) => void;
  onWarm?: (code: string) => void;
  onToggleFav?: (code: string, next: boolean) => void;
  featured?: boolean;
}

// shortcut: hand-picked list of recently added games, replace with a release date on GameInfo when there is one.
const NEW_GAMES = new Set(['monopoly']);

const DIFF_LABEL: Record<string, string> = { easy: 'Dễ chơi', medium: 'Vừa', hard: 'Chiến thuật' };

export function GameCard({ game, tables, quickBusy, onQuickPlay, onWarm, onToggleFav, featured }: Props) {
  const liveTables = tables ?? game.activeRooms ?? 0;
  const tag = NEW_GAMES.has(game.code) ? 'MỚI' : game.featured || liveTables >= 2 ? 'HOT' : null;

  return (
    <article
      data-code={game.code}
      className={'hub-game-card' + (featured ? ' hub-game-featured' : '')}
      onMouseEnter={() => onWarm?.(game.code)}
      onFocusCapture={() => onWarm?.(game.code)}
    >
      <div className="hub-game-art" style={{ '--art': gameColor(game.code) } as CSSProperties}>
        {tag && <span className={'hub-game-tag' + (tag === 'MỚI' ? ' is-new' : '')}>{tag}</span>}
        {onToggleFav && (
          <button
            type="button"
            className={'hub-game-fav' + (game.isFavorite ? ' is-fav' : '')}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onToggleFav(game.code, !game.isFavorite);
            }}
            aria-label={game.isFavorite ? `Bỏ yêu thích ${game.name}` : `Yêu thích ${game.name}`}
            aria-pressed={Boolean(game.isFavorite)}
            title={game.isFavorite ? 'Bỏ yêu thích' : 'Thêm vào yêu thích'}
          >
            {game.isFavorite ? '♥' : '♡'}
          </button>
        )}
        {liveTables > 0 && (
          <span className="hub-game-tables">
            <span className="live-indicator" aria-hidden="true" /> {liveTables} bàn
          </span>
        )}
        <Link href={'/play/?game=' + encodeURIComponent(game.code)} aria-label={`Chi tiết ${game.name}`}>
          <GameIcon code={game.code} />
        </Link>
      </div>
      <div className="hub-game-copy">
        <Link href={'/play/?game=' + encodeURIComponent(game.code)} style={{ color: 'inherit' }}>
          <h3>{game.name}</h3>
        </Link>
        <div className="hub-game-meta">
          <span>{game.minPlayers === game.maxPlayers ? `${game.minPlayers} người` : `${game.minPlayers}–${game.maxPlayers} người`}</span>
          {game.estMinutes ? <span>~{game.estMinutes}p</span> : null}
          {game.difficulty && DIFF_LABEL[game.difficulty] ? <span>{DIFF_LABEL[game.difficulty]}</span> : null}
          {(game.friendsPlayed ?? 0) > 0 ? <span>👥 {game.friendsPlayed} bạn</span> : null}
        </div>
        <p className="hub-game-description">{game.description || 'Mời bạn bè vào bàn và bắt đầu ván mới.'}</p>
        <div className="hub-game-footer">
          <div className="hub-game-actions">
            <button
              type="button"
              className="btn btn-primary btn-quick-play"
              disabled={quickBusy}
              onClick={() => onQuickPlay(game.code)}
              aria-label={`Chơi nhanh ${game.name}`}
            >
              {quickBusy ? 'Đang ghép…' : '⚡ Chơi ngay'}
            </button>
            <Link
              className="hub-game-link btn btn-ghost"
              href={'/create/?game=' + encodeURIComponent(game.code)}
              onClick={() => pushRecent(game.code)}
              aria-label={`Tạo phòng ${game.name}`}
            >
              Tạo bàn
            </Link>
          </div>
        </div>
      </div>
    </article>
  );
}

export function GameCardSkeleton() {
  return (
    <div className="hub-game-card sk-card" aria-hidden="true">
      <div className="hub-game-art"><span className="sk sk-icon" /></div>
      <div className="hub-game-copy">
        <span className="sk sk-line" />
        <span className="sk sk-line sk-short" />
        <span className="sk sk-line sk-short" />
      </div>
    </div>
  );
}
