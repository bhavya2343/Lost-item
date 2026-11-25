import React from 'react';
import { ArrowUpRight, Compass, MapPin, Navigation } from 'lucide-react';
import { MapDrawing } from './Illustrations.jsx';

export default function CampusHero({ onExplore, onPlace }) {
  return <section className="hero panoramic-hero" aria-label="Explore your campus">
    <img className="campus-panorama" src="/campus-panorama.svg" alt="Illustrated panoramic campus with brick buildings, landscaped courtyards, and tree-lined walkways" fetchPriority="high" />
    <div className="panorama-shade" />
    <div className="hero-copy">
      <span className="hero-eyebrow"><span />600 ACRES. A WORLD TO DISCOVER.</span>
      <h2>Big campus.<br />Small worries.</h2>
      <p>Find your way, find your things,<br />and find where you belong.</p>
      <button className="button primary" onClick={onExplore}>Explore your campus<ArrowUpRight size={17} /></button>
      <div className="hero-footnote"><Compass size={14} /><span>A fresh perspective on your everyday places.</span></div>
    </div>
    <div className="panorama-view-label"><span className="status-dot" />CAMPUS EXPLORER</div>
    <button className="panorama-location" onClick={() => onPlace('center')}><span className="panorama-pin"><MapPin size={19} /></span><span>Student square<small>Every campus day starts somewhere.</small></span><ArrowUpRight size={14} /></button>
    <div className="panorama-compass" aria-hidden="true"><span>N</span><Navigation size={22} fill="currentColor" /></div>
    <button className="panorama-map-button" onClick={onExplore} aria-label="Explore the illustrated campus map"><div><MapDrawing hero /></div><span>Open campus map<ArrowUpRight size={13} /></span></button>
    <span className="panorama-caption">An illustrated campus perspective</span>
  </section>;
}
