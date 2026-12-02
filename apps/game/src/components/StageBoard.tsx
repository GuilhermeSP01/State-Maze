import { memo, type CSSProperties, type RefObject } from 'react';
import type { Position } from '@state-maze/stages';
import { isDoorOpen, type Direction, type GameState } from '@state-maze/game-core';
import { groupColor, tileAppearance, tileMark } from '@state-maze/game-core/tileAppearance';
import { useTranslation } from 'react-i18next';
import type { PlayerReaction, ScreenTransition } from '../hooks/useAnimatedGame';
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
  ref: RefObject<HTMLDivElement | null>;
  stageNumber: number;
  game: GameState;
  visualPosition: Position;
  isAnimating: boolean;
  transition?: ScreenTransition;
  reaction: PlayerReaction;
  onMove: (direction: Direction) => void;
  disabled: boolean;
  lighting: LightingOptions;
};

export default function StageBoard({
  ref, stageNumber, game, visualPosition, isAnimating, transition, reaction, onMove, disabled, lighting,
}: StageBoardProps) {
  const { t } = useTranslation();
  const inputHandlers = usePlayerControls(onMove, !disabled, () => ref.current?.focus({ preventScroll: true }));
  let aspectRatio: number | undefined;
  let originTransform: string | undefined;
  let destinationTransform: string | undefined;
  if (transition) {
    const { direction, progress, game: destination } = transition;
    const originHeight = game.map.length / game.map[0].length;
    const destinationHeight = destination.map.length / destination.map[0].length;
    aspectRatio = 1 / (originHeight * (1 - progress) + destinationHeight * progress);

    // For vertical travel, use the height of the board that starts above the other.
    const vertical = direction === 'up' || direction === 'down';
    const travel = 100 * (direction === 'up' ? destinationHeight : direction === 'down' ? originHeight : 1);
    const signedTravel = direction === 'right' || direction === 'down' ? -travel : travel;
    const translate = vertical ? 'translateY' : 'translateX';
    originTransform = `${translate}(${progress * signedTravel}cqi)`;
    destinationTransform = `${translate}(${(progress - 1) * signedTravel}cqi)`;
  }

  return (
    <div
      className="stage-board-viewport"
      data-transition={transition?.direction}
      data-input-enabled={disabled ? undefined : true}
      style={{ aspectRatio }}
      {...inputHandlers}
    >
      <BoardGrid
        game={game}
        visualPosition={visualPosition}
        reaction={reaction}
        lighting={lighting}
        transform={originTransform}
        playerOpacity={transition && Math.max(0, 1 - transition.progress * 2)}
        interaction={{ ref, disabled, isAnimating, label: t('board.label', { number: stageNumber }) }}
      />
      {/* Keep the incoming canvas alive so switching screens can reuse its WebGL program. */}
      {(game.screens?.length ?? 0) > 1 && (
        <BoardGrid
          game={transition?.game ?? game}
          visualPosition={transition?.visualPosition ?? visualPosition}
          standby={!transition}
          reaction={reaction}
          lighting={lighting}
          transform={destinationTransform}
          playerOpacity={transition && Math.max(0, transition.progress * 2 - 1)}
        />
      )}
    </div>
  );
}

type BoardGridProps = Pick<StageBoardProps, 'game' | 'visualPosition' | 'reaction' | 'lighting'> & {
  standby?: boolean;
  transform?: string;
  playerOpacity?: number;
  interaction?: Pick<StageBoardProps, 'ref' | 'disabled' | 'isAnimating'> & {
    label: string;
  };
};

function BoardGrid({ game, visualPosition, reaction, lighting, standby = false, transform, playerOpacity, interaction }: BoardGridProps) {
  const playerTile = game.map[game.player.row][game.player.column];

  return (
    <div
      ref={interaction?.ref}
      className={standby ? undefined : 'stage-board'}
      hidden={standby}
      role={interaction && 'table'}
      tabIndex={interaction && (interaction.disabled ? -1 : 0)}
      aria-busy={interaction?.isAnimating}
      aria-label={interaction?.label}
      aria-hidden={interaction ? undefined : true}
      style={{
        gridTemplateColumns: `repeat(${game.map[0].length}, minmax(0, 1fr))`,
        transform,
      }}
    >
      {!standby && <BoardTiles map={game.map} doorGroups={game.doorGroups} playerRow={game.player.row} playerColumn={game.player.column} />}
      <BoardLighting map={game.map} doorGroups={game.doorGroups} options={lighting} active={!standby} />
      {!standby && <span
        className="stage-player"
        aria-hidden="true"
        style={{
          width: `${50 / game.map[0].length}%`,
          left: `${((visualPosition.column + 0.5) / game.map[0].length) * 100}%`,
          top: `${((visualPosition.row + 0.5) / game.map.length) * 100}%`,
          opacity: playerOpacity,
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
      </span>}
    </div>
  );
}

const BoardTiles = memo(function BoardTiles({ map, doorGroups, playerRow, playerColumn }: {
  map: GameState['map'];
  doorGroups: GameState['doorGroups'];
  playerRow: number;
  playerColumn: number;
}) {
  const { t } = useTranslation();
  return (
    <>
      {map.map((row, rowIndex) => (
        <div className="stage-board-row" role="row" key={rowIndex}>
          {row.map((tile, columnIndex) => {
            const hasPlayer = playerRow === rowIndex && playerColumn === columnIndex;

            const special = typeof tile === 'object';
            const group = special && 'group' in tile ? tile.group : undefined;
            const mark = special ? tileMark(tile, doorGroups) : '';
            const closedDoor = special && tile.kind === 'door' && !isDoorOpen(doorGroups, tile.group);
            const label = special && tile.kind === 'corner'
              ? t('board.corner', {
                corner: t(`board.corners.${tile.corner}`),
                floor: t(tile.floor === 'neutral' ? 'board.neutral' : tileLabels[tile.floor]),
              })
              : special && tile.kind === 'exit'
              ? t('board.exit', { direction: t(`board.directions.${tile.direction}`) })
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
                    {...tileAppearance(tile, doorGroups)}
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
    </>
  );
});
