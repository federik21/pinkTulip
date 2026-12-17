import React from 'react';
import { GameState, Room, ROOM_EFFECT_LABELS, getRoomEffect, hexKey } from '@brw/game-engine';
import { FeedbackPulse, useGameFeedback } from './CombatFeedback';
import { ModelEffectMarkers, RoomTrapTokens } from './ModelEffects';
import { evocationIcon } from './EvocationsPanel';
import { MAGE_SYMBOLS as emoji, MAGE_COLOR_NAMES, cubeSegments, evocationNumber, mageStyle, ownerColor, ownerName, roomModelLayout, roomNameLines, roomStatus } from './presentation';
import { ISO_TILT, ISO_WALL, ISO_WALL_ANGLE, Projection, isoFloorPath, isoRimPath, isoWalls } from './boardProjection';
import './lodge-iso.css';

/** What the rules layer decides about a room for the current viewer; the board only draws it. */
export type RoomInteraction = { highlighted: boolean; chosen: boolean; activate: () => void };

type Props = {
 game: GameState;
 viewerId: string;
 actingPlayerId?: string;
 selectedRoomId: string | null;
 showRoomEffects: boolean;
 feedback: ReturnType<typeof useGameFeedback>;
 projection: Projection;
 style?: React.CSSProperties;
 interaction: (room: Room) => RoomInteraction;
};

export function roomEffectLines(text: string): string[] {
 const lines: string[] = [];
 let line = '';
 for (const word of text.split(' ')) {
  if (line && `${line} ${word}`.length > 18) { lines.push(line); line = word; }
  else line = line ? `${line} ${word}` : word;
 }
 if (line) lines.push(line);
 return lines;
}

const effectLabel = (room: Room) => { const effect = getRoomEffect(room); return effect ? ROOM_EFFECT_LABELS[effect] : 'Protected starting room'; };

export function LodgeBoard({ game, viewerId, actingPlayerId, selectedRoomId, showRoomEffects, feedback, projection, style, interaction }: Props) {
 const rooms = projection.sortKey ? [...game.board.rooms].sort((a, b) => projection.sortKey!(a.tiles[0]) - projection.sortKey!(b.tiles[0])) : game.board.rooms;
 return <svg className={`board board-${projection.view}`} style={style} viewBox={projection.viewBox(game.board.rooms.map(r => r.tiles[0]))} role="group" aria-label="Hexagonal lodge board">
  {projection.view === 'iso' && <IsoDefs/>}
  {rooms.map(r => <RoomTile key={r.id} room={r} game={game} viewerId={viewerId} actingPlayerId={actingPlayerId} selected={selectedRoomId === r.id}
   showRoomEffects={showRoomEffects} feedback={feedback} projection={projection} interaction={interaction(r)}/>)}
 </svg>;
}

// Shared procedural textures for the 2.5D rooms. They only add light, shade and
// texture over the room's own CSS colour, so every room state keeps its palette.
function IsoDefs() {
 return <defs>
  <linearGradient id="iso-floor-light" x1="0" y1="0" x2="1" y2="1">
   <stop offset="0" stopColor="#fff" stopOpacity=".2"/>
   <stop offset=".5" stopColor="#fff" stopOpacity="0"/>
   <stop offset="1" stopColor="#000" stopOpacity=".3"/>
  </linearGradient>
  <pattern id="iso-flagstones" width="11" height="11" patternUnits="userSpaceOnUse" patternTransform={`scale(1 ${ISO_TILT}) rotate(45)`}>
   <path d="M0 0H11M0 0V11" fill="none" stroke="#000" strokeOpacity=".3" strokeWidth=".7"/>
   <path d="M1 1H10" fill="none" stroke="#fff" strokeOpacity=".09" strokeWidth=".6"/>
  </pattern>
  {(['left', 'right'] as const).map(side => <pattern key={side} id={`iso-bricks-${side}`} width="8" height="6" patternUnits="userSpaceOnUse" patternTransform={`skewY(${side === 'left' ? ISO_WALL_ANGLE : -ISO_WALL_ANGLE})`}>
   <path d="M0 0H8M0 3H8M0 0V3M4 3V6" fill="none" stroke="#000" strokeOpacity=".38" strokeWidth=".45"/>
  </pattern>)}
 </defs>;
}

function IsoRoomBody() {
 const walls = isoWalls();
 return <>
  <path className="iso-shadow" d={isoFloorPath(5, ISO_WALL + 5)} aria-hidden="true"/>
  <path className="iso-wall iso-wall-left" d={walls.left}/>
  <path className="iso-wall iso-wall-right" d={walls.right}/>
  <path className="iso-bricks iso-bricks-left" d={walls.left} aria-hidden="true"/>
  <path className="iso-bricks iso-bricks-right" d={walls.right} aria-hidden="true"/>
 </>;
}

function IsoFloorArt() {
 return <g className="iso-floor-art" aria-hidden="true">
  <path className="iso-floor-tiles" d={isoFloorPath()}/>
  <path className="iso-floor-light" d={isoFloorPath()}/>
  <path className="iso-rim" d={isoRimPath}/>
 </g>;
}

const TokenShadow = ({ radius }: { radius: number }) => <ellipse className="token-shadow" cy={radius * .9} rx={radius * .95} ry={radius * .38} aria-hidden="true"/>;

type TileProps = Omit<Props, 'selectedRoomId' | 'style' | 'interaction'> & { room: Room; selected: boolean; interaction: RoomInteraction };

function RoomTile({ room: r, game, viewerId, actingPlayerId, selected, showRoomEffects, feedback, projection, interaction }: TileProps) {
 const { x, y } = projection.project(r.tiles[0]);
 const occupants = game.players.filter(p => r.tiles.some(tile => hexKey(p.wizard.position) === hexKey(tile)));
 const summons = game.evocations.filter(e => r.tiles.some(tile => hexKey(e.position) === hexKey(tile)));
 const modelLayout = roomModelLayout(occupants.length + summons.length);
 const contributions = Object.entries(r.cubesByPlayer).filter(([, n]) => n > 0);
 const segments = cubeSegments(r.cubesByPlayer, r.instability, r.instabilityLimit);
 const { highlighted, chosen, activate } = interaction;
 const iso = projection.view === 'iso';
 const className = ['hex', occupants.some(p => p.id === actingPlayerId) && 'acting-room', r.reconstructed && 'rebuilt', r.startingFor && 'start-room',
  r.id === 'room-0,0' && 'central', selected && 'selected', highlighted && 'reachable', chosen && 'pick-chosen'].filter(Boolean).join(' ');
 const label = `${r.name}, ${r.startingFor ? 'protected starting room' : roomStatus(r)}${!r.reconstructed ? contributions.map(([id, n]) => `, ${ownerName(game, id)}: ${n} cubes`).join('') : ''}${occupants.map(p => `, ${p.name}`).join('')}${summons.map(e => `, ${e.name} #${evocationNumber(game, e)} of ${ownerName(game, e.assignedTo ?? e.playerId)}`).join('')}`;
 return <g data-room-id={r.id} data-color={r.color ?? undefined} transform={`translate(${x},${y})`} className={className} role="button" tabIndex={0} aria-label={label}
  onClick={activate} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); activate(); } }}>
  <title>{r.name}{r.color ? ` · ${r.color}` : ''} · {effectLabel(r)}{r.reconstructed ? ` · Rebuilt · ${roomStatus(r)}` : ` · Rewards ${r.rewards.join('/')} VP`}</title>
  <g className="room-lift">
  {iso && <IsoRoomBody/>}
  <polygon points={projection.floor}/>
  {iso && <IsoFloorArt/>}
  <FeedbackPulse feedback={feedback} kind="ROOM" targetId={r.id} svg/>
  <RoomTrapTokens game={game} viewerId={viewerId} roomId={r.id}/>
  <text className={`room-name${showRoomEffects ? ' room-effect-name' : ''}`} aria-hidden="true">{(showRoomEffects ? roomEffectLines(effectLabel(r)) : roomNameLines(r.name)).map((line, i) => <tspan x={0} y={(showRoomEffects ? -27 : -21) + i * (showRoomEffects ? 5 : 7)} key={i}>{line}{i === 0 ? ' ' : ''}</tspan>)}</text>
  {occupants.length ? occupants.map((p, i) => {
   const token = modelLayout(i), radius = token.radius * 1.12;
   return <g key={p.id} transform={`translate(${token.x},${token.y})`}>
    <FeedbackPulse feedback={feedback} kind="MAGE" targetId={p.id} svg/>
    {iso && <TokenShadow radius={radius}/>}
    <g className={p.id === actingPlayerId ? 'acting-mage-token' : ''} data-mage-id={p.id} style={mageStyle(p.id)}><title>{p.name} · {MAGE_COLOR_NAMES[p.id]}</title><circle className="mage-token-disc" r={radius}/><text className="occupants" style={{ fontSize: radius * 1.8 }} y={radius * .6}>{emoji[p.id]}</text></g>
    <ModelEffectMarkers game={game} viewerId={viewerId} modelId={p.id} radius={radius}/>
   </g>;
  }) : !summons.length && <text className="empty-room-icon" y={0}>{r.startingFor ? '⌂' : r.reconstructed ? '❖' : r.id === 'room-0,0' ? '✺' : '·'}</text>}
  {summons.length > 0 && <g className="evocation-markers">{summons.map((e, i) => {
   const token = modelLayout(occupants.length + i);
   const big = e.kind === 'COLOSSUS', tr = big ? token.radius * 1.35 : token.radius, nightmare = e.archetype === 'NIGHTMARE', colorOwner = nightmare ? e.assignedTo ?? e.playerId : e.playerId;
   return <g className={`evocation-marker${big ? ' big-evocation' : ''}${nightmare ? ' nightmare-marker' : ''}`} data-evocation-id={e.id} data-owner-id={colorOwner} style={mageStyle(colorOwner)} transform={`translate(${token.x},${token.y})`} key={e.id}>
    <title>{ownerName(game, colorOwner)} · {e.name} #{evocationNumber(game, e)}</title>
    <FeedbackPulse feedback={feedback} kind="EVOCATION" targetId={e.id} svg/>
    {iso && <TokenShadow radius={tr}/>}
    {nightmare ? <path className="nightmare-crescent" d="M 0 -5 A 5 5 0 1 0 0 5 A 3 5 0 1 1 0 -5 Z" transform={`rotate(${((e.slot ?? 1) - 1) * 90}) scale(${tr / 5})`}/> : <circle className="mage-token-disc evocation-token-disc" r={tr}/>}
    <text aria-hidden="true" style={{ fontSize: tr * 1.2 }} y={tr * .4}>{evocationIcon(e)}</text>
    <ModelEffectMarkers game={game} viewerId={viewerId} modelId={e.id} radius={tr}/>
   </g>;
  })}</g>}
  {r.startingFor ? <text className="start-label" y={17}>START</text> : r.reconstructed ? <g className={`rebuilt-badge ${r.specialUsed ? 'used' : 'ready'}`}><rect x={-18} y={10} width={36} height={12} rx={3}/><text y={18.5}>{roomStatus(r)}</text></g> : <g className="capacity-badge">
   <rect className="capacity-background" x={-18} y={10} width={36} height={12} rx={3}/>
   {segments.length ? segments.map(segment => <rect className="capacity-fill" data-owner-id={segment.id} data-cubes={segment.count} key={segment.id} x={-17 + 34 * segment.start} y={11} width={34 * segment.fraction} height={10} style={{ fill: ownerColor(segment.id) }}/>) : <rect className="capacity-fill" x={-17} y={11} width={0} height={10}/>}
   <text className="cube-count" y={18.5}>◆ {r.instability}/{r.instabilityLimit}</text>
  </g>}
  {!r.startingFor && !r.reconstructed && contributions.map(([id, n], i) => <g className="cube-owner" transform={`translate(${(i - (contributions.length - 1) / 2) * 5},26)`} key={id}><title>{ownerName(game, id)}: {n} cubes</title><circle r={2.5} fill={ownerColor(id)}/><text y={1.3}>{n}</text></g>)}
  </g>
 </g>;
}
