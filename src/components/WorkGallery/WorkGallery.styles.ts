import { styled } from "styled-components";

export const Section = styled.section`
  padding: clamp(52px, 6vw, 92px) 0;
  background: #0c0b0a;
  .selection {
    display: grid;
    grid-template-columns: minmax(0, 1.65fr) minmax(0, 1fr);
    gap: clamp(24px, 6vw, 88px);
    align-items: start;
    margin-top: clamp(28px, 4vw, 56px);
  }
  .side-works {
    display: grid;
    gap: clamp(20px, 3vw, 36px);
  }
  .card {
    min-width: 0;
  }
  .image {
    display: block;
    overflow: hidden;
    width: 100%;
    padding: 0;
    border: 1px solid #554632;
    background: #171412;
    aspect-ratio: 1.84;
  }
  .image:hover {
    border-color: #e6c78b;
  }
  .image:focus-visible {
    outline-offset: -5px;
  }
  .image img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
  .featured .image {
    aspect-ratio: 5 / 5.2;
  }
  .featured .image img {
    object-position: center;
  }
  .card-caption {
    padding-top: 12px;
  }
  .card h3 {
    font:
      400 clamp(18px, 2.4vw, 30px) / 1.08 "Tinos",
      Georgia,
      serif;
    color: #f3eadb;
    margin: 0 0 5px;
  }
  .featured h3 {
    font-size: clamp(26px, 3vw, 38px);
  }
  .card p,
  .viewer-label {
    color: #edc451;
    font-size: 11px;
    letter-spacing: 0.12em;
    text-transform: uppercase;
    margin: 0;
  }
  .gallery-actions {
    margin-top: 34px;
  }
  .view-all {
    width: 100%;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    min-height: 52px;
    padding: 10px 0;
    border: 0;
    border-block: 1px solid #574831;
    color: #edc451;
    background: transparent;
    text-align: left;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    font-size: 12px;
  }
  .view-all:hover {
    color: #fff3da;
  }
  .view-all span {
    font-size: 20px;
  }
  .archive:not([hidden]) {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 32px 22px;
    margin-top: 28px;
  }
  .archive .image {
    aspect-ratio: 1 / 1;
  }

  dialog {
    width: min(950px, calc(100% - 28px));
    max-height: calc(100dvh - 24px);
    max-width: calc(100% - 12px);
    padding: 0;
    border: 1px solid #645235;
    background: #100e0c;
    overflow: auto;
  }
  dialog::backdrop {
    background: #000e;
  }
  .viewer-shell {
    padding: clamp(10px, 2.6vw, 24px);
  }
  .viewer-top,
  .viewer-bottom {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }
  .artwork-stage {
    display: grid;
    place-items: center;
    min-height: 0;
    height: min(66vh, max(120px, calc(100dvh - 154px)));
    background: #080706;
    margin-block: 8px 12px;
    touch-action: pan-y pinch-zoom;
  }
  .artwork-stage img {
    width: auto;
    height: auto;
    max-width: 100%;
    max-height: min(66vh, max(120px, calc(100dvh - 154px)));
    margin: 0;
  }
  .artwork-stage[data-zoomed="true"] {
    display: block;
    overflow: auto;
    overscroll-behavior: contain;
    touch-action: auto;
  }
  .artwork-stage[data-zoomed="true"] img {
    width: 100%;
    min-width: 165%;
    max-width: none;
    max-height: none;
  }
  dialog .zoom-button[aria-pressed="true"] {
    background: #302619;
  }
  .viewer-nav {
    display: flex;
    gap: 8px;
    flex-shrink: 0;
  }
  dialog .viewer-button {
    display: grid;
    place-items: center;
    width: 44px;
    height: 44px;
    padding: 0;
    margin: 0;
    float: none;
    border: 1px solid #685637;
    border-radius: 2px;
    color: #edc451;
    background: #17130e;
  }
  dialog .viewer-button:hover {
    background: #302619;
  }
  .viewer-button svg {
    width: 22px;
    height: 22px;
  }
  .artwork-caption {
    display: grid;
    gap: 4px;
    min-width: 0;
  }
  .artwork-caption strong {
    font:
      400 clamp(19px, 3vw, 29px) / 1 "Tinos",
      Georgia,
      serif;
  }
  .artwork-caption span {
    color: #edc451;
    font-size: 12px;
  }
  @media (max-width: 670px) {
    .selection {
      grid-template-columns: 1fr;
    }
    .side-works,
    .archive:not([hidden]) {
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 22px 14px;
    }
    .side-works .image {
      aspect-ratio: 1 / 1;
    }
    .featured .image {
      aspect-ratio: 5 / 5.4;
    }
  }
`;
