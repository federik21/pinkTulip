import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Card, SpellSide } from '@brw/game-engine';
import { getCardImage } from './cardImages';

const CARD_RATIO = 744 / 1040;
type Anchor = { left: number; right: number; top: number; height: number };

function previewWidth(ratio: number, reserve = 24): number {
 return Math.max(120, Math.min(380, window.innerWidth - 24, (window.innerHeight - reserve) * ratio));
}

function zoomStyle(anchor: Anchor, ratio: number): React.CSSProperties {
 const width = previewWidth(ratio);
 const height = width / ratio;
 const left = anchor.right + 12 + width <= window.innerWidth - 8 ? anchor.right + 12 : Math.max(8, anchor.left - 12 - width);
 const top = Math.min(Math.max(8, anchor.top + anchor.height / 2 - height / 2), Math.max(8, window.innerHeight - height - 8));
 return { left, top, width };
}

function centeredZoomStyle(ratio: number): React.CSSProperties {
 const actionsHeight = 60;
 const width = previewWidth(ratio, 24 + actionsHeight);
 const height = width / ratio;
 return { left: Math.max(8, (window.innerWidth - width) / 2), top: Math.max(8, (window.innerHeight - height - actionsHeight) / 2), width };
}

/** Only one touch preview is open at a time. */
let closeActiveTouchPreview: (() => void) | null = null;

/**
 * Card scan. Full cards show both faces; `half` shows only the active face (light on top, dark rotated 180°).
 * Hovering with a mouse shows a larger copy of the whole card, oriented like the active side.
 * On touch, the first tap shows the enlarged card without activating it; the next tap goes through to the card's own action.
 */
export function CardImage({ card, side = 'LIGHT', half = false, onSelect, onRotate }: { card: Card; side?: SpellSide; half?: boolean; onSelect?: () => void; onRotate?: () => void }) {
 const image = getCardImage(card);
 if (!image) return null;
 const dark = side === 'DARK' && !card.lightOnly;
 return <ScanImage image={image} alt={`${card.name}${dark ? ' (dark side)' : ''}`} dark={dark} half={half} onSelect={onSelect} onRotate={onRotate} />;
}

type ScanImageProps = { image: { thumb: string; large: string }; alt: string; dark?: boolean; half?: boolean; className?: string; ratio?: number; onSelect?: () => void; onRotate?: () => void };

/** Scanned card picture with the shared hover/touch zoom. */
export function ScanImage({ image, alt, dark = false, half = false, className = 'card-image', ratio = CARD_RATIO, onSelect, onRotate }: ScanImageProps) {
 const [anchor, setAnchor] = useState<Anchor | null>(null);
 const [touchPreview, setTouchPreview] = useState(false);
 const frameRef = useRef<HTMLSpanElement>(null);
 const previewRef = useRef<HTMLDivElement>(null);
 const pointerTypeRef = useRef('');
 const previewingRef = useRef(false);

 useEffect(() => {
  if (!touchPreview) return;
  const close = () => {
   previewingRef.current = false;
   setTouchPreview(false);
  };
  closeActiveTouchPreview?.();
  closeActiveTouchPreview = close;
  const dismissOutside = (event: PointerEvent) => {
   const target = event.target as Node;
   if (!frameRef.current?.contains(target) && !previewRef.current?.contains(target)) close();
  };
  document.addEventListener('pointerdown', dismissOutside);
  return () => {
   document.removeEventListener('pointerdown', dismissOutside);
   if (closeActiveTouchPreview === close) closeActiveTouchPreview = null;
  };
 }, [touchPreview]);

 const closePreview = () => {
  previewingRef.current = false;
  setTouchPreview(false);
 };
 // Inside an open modal dialog the top layer would otherwise hide the preview.
 const portalHost = (): HTMLElement => frameRef.current?.closest('dialog') ?? document.body;
 const zoomImage = <img src={image.large} alt="" className={dark ? 'is-dark' : undefined} draggable={false} />;
 return <span
  ref={frameRef}
  className={`${className}${half ? ' is-half' : ''}${dark ? ' is-dark' : ''}`}
  data-card-side={dark ? 'DARK' : 'LIGHT'}
  onPointerDown={event => { pointerTypeRef.current = event.pointerType; }}
  onPointerEnter={event => {
   if (event.pointerType !== 'mouse') return;
   const rect = event.currentTarget.getBoundingClientRect();
   setAnchor({ left: rect.left, right: rect.right, top: rect.top, height: rect.height });
  }}
  onPointerLeave={() => setAnchor(null)}
  onClickCapture={event => {
   const touch = pointerTypeRef.current === 'touch';
   pointerTypeRef.current = '';
   if (!touch) return;
   if (previewingRef.current) {
    previewingRef.current = false;
    setTouchPreview(false);
    return;
   }
   event.stopPropagation();
   event.preventDefault();
   previewingRef.current = true;
   setTouchPreview(true);
  }}
 >
  <img src={image.thumb} alt={alt} draggable={false} loading="lazy" />
  {anchor && createPortal(<div className="card-zoom" role="presentation" style={zoomStyle(anchor, ratio)}>{zoomImage}</div>, portalHost())}
  {touchPreview && createPortal(<div ref={previewRef} className="card-zoom is-touch" role="presentation" style={centeredZoomStyle(ratio)}>
   {zoomImage}
   <div className="card-zoom-actions">
    {onSelect && <button type="button" onClick={() => { closePreview(); onSelect(); }}>Select</button>}
    {onRotate && <button type="button" onClick={() => onRotate()}>Rotate</button>}
    <button type="button" onClick={closePreview}>Close</button>
   </div>
  </div>, portalHost())}
 </span>;
}
