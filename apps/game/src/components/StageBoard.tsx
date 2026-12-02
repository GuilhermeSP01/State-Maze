import type { CSSProperties, Ref } from 'react';
import type { Position } from '@state-maze/stages';
import { isDoorOpen, type Direction, type GameState } from '@state-maze/game-core';
import { groupColor, tileAppearance, tileMark } from '@state-maze/game-core/tileAppearance';
import { useTranslation } from 'react-i18next';
import type { PlayerReaction } from '../hooks/useAnimatedGame';
import { usePlayerControls } from '../hooks/usePlayerControls';
import BoardLighting, { type LightingOptions } from './BoardLighting';
import '@state-maze/game-core/tile-appearance.css';
import './StageBoard.css';

const tileLabels = {
  0: 'board.floorOff',
  1: 'board.floorOn',
  2: 'board.wall',
} as const;

type StageBoardProps = {
  ref: Ref<HTMLDivElement>;
  stageNumber: number;
  game: GameState;
  visualPosition: Position;
  isAnimating: boolean;
  reaction: PlayerReaction;
  onMove: (direction: Direction) => void;
  disabled: boolean;
  lighting: LightingOptions;
};

export default function StageBoard({
  ref, stageNumber, game, visualPosition, isAnimating, reaction, onMove, disabled, lighting,
}: StageBoardProps) {
  const { t } = useTranslation();
  const inputHandlers = usePlayerControls(onMove, !disabled);
  const playerTile = game.map[game.player.row][game.player.column];

  return (
    <div
      ref={ref}
      className="stage-board"
      role="table"
      tabIndex={disabled ? -1 : 0}
      aria-busy={isAnimating}
      aria-label={t('board.label', { number: stageNumber })}
      style={{
        gridTemplateColumns: `repeat(${game.map[0].length}, minmax(0, 1fr))`,
      }}
      {...inputHandlers}
    >
      {game.map.map((row, rowIndex) => (
        <div className="stage-board-row" role="row" key={rowIndex}>
          {row.map((tile, columnIndex) => {
            const hasPlayer = game.player.row === rowIndex && game.player.column === columnIndex;

            const special = typeof tile === 'object';
            const group = special && 'group' in tile ? tile.group : undefined;
            const mark = special ? tileMark(tile, game.doorGroups) : '';
            const closedDoor = special && tile.kind === 'door' && !isDoorOpen(game.doorGroups, tile.group);
            const label = special && tile.kind === 'corner'
              ? t('board.corner', {
                corner: t(`board.corners.${tile.corner}`),
                floor: t(tile.floor === 'neutral' ? 'board.neutral' : tileLabels[tile.floor]),
              })
              : special
              ? t(`board.${tile.kind === 'door' ? (closedDoor ? 'doorClosed' : 'doorOpen') : tile.kind}`, { group, mark })
              : t(tileLabels[tile], { context: hasPlayer ? 'player' : undefined });
            const tileLabel = special && (tile.kind === 'brake' || tile.kind === 'switch')
              ? `${label}, ${t(tile.floor === 0 || tile.floor === 1 ? tileLabels[tile.floor] : 'board.neutral')}`
              : label;

            return (
              <div
                className="stage-tile"
                data-tile={special ? tile.kind : tile}
                role="cell"
                aria-label={special && hasPlayer ? t('board.withPlayer', { tile: tileLabel }) : tileLabel}
                key={columnIndex}
              >
                {special && (
                  <span
                    className="special-tile"
                    {...tileAppearance(tile, game.doorGroups)}
                    aria-hidden="true"
                    style={group ? { '--tile-group-color': groupColor(group) } as CSSProperties : undefined}
                  >
                    {tile.kind === 'deflector' && <span className="special-tile-legacy">{tile.orientation}</span>}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      ))}
      <BoardLighting map={game.map} doorGroups={game.doorGroups} options={lighting} />
      <span
        className="stage-player"
        aria-hidden="true"
        style={{
          width: `${50 / game.map[0].length}%`,
          left: `${((visualPosition.column + 0.5) / game.map[0].length) * 100}%`,
          top: `${((visualPosition.row + 0.5) / game.map.length) * 100}%`,
        }}
      >
        <span
          key={reaction.sequence}
          className="player-body"
          data-phase={reaction.phase}
          data-direction={reaction.direction}
          data-lit={playerTile === 1 || (typeof playerTile === 'object' && playerTile.kind === 'corner' && playerTile.floor === 1)}
        >
          <span className="player-eyes" data-gaze={reaction.gaze} />
        </span>
      </span>
    </div>
  );
}
