import { styled } from "styled-components";
import { Container } from "../Shared";
import { theme } from "../../styles/theme";

export const Section = styled.section`
  border-bottom: 1px solid #40351e;
  ${Container} {
    display: grid;
    grid-template-columns: minmax(0, 1.05fr) minmax(0, 1fr);
    align-items: center;
    gap: clamp(32px, 6vw, 90px);
    padding-block: clamp(26px, 4vw, 64px);
  }
  .hero-kicker {
    display: none;
  }
  h1 {
    font-family: "Tinos", Georgia, serif;
    font-style: italic;
    font-size: clamp(40px, 6vw, 88px);
    letter-spacing: -0.065em;
    line-height: 0.91;
    margin: 0 0 20px;
    color: ${theme.colors.gold};
    padding: 0.08em 0.12em 0.12em;
    margin-inline: -0.12em;
    @supports (background-clip: text) {
      background: ${theme.gradients.gold};
      background-clip: text;
      color: transparent;
    }
    @media (forced-colors: active) {
      background: none;
      color: CanvasText;
    }
  }
  h1 span {
    display: block;
  }
  .intro {
    color: #f5eddf;
    font-size: clamp(16px, 2.15vw, 25px);
    margin: 0 0 5px;
    line-height: 1.35;
  }
  .studio-note {
    color: #cbbba1;
    font-size: 13px;
    margin: 0;
  }
  .studio-note span {
    padding-inline: 3px;
  }
  .actions {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px 24px;
    margin-top: 25px;
  }
  .actions .work-link {
    min-height: 44px;
    gap: 8px;
    color: #edc451;
    text-transform: none;
    letter-spacing: 0.02em;
    font-size: 14px;
    padding: 7px 0;
    background: none;
    border: none;
    text-decoration: underline;
    text-underline-offset: 5px;
  }
  .actions a::before,
  .actions button::before {
    display: none;
  }
  .actions .request {
    background: #060606;
    border-color: #edc451;
    color: #fff;
    padding: 12px 15px;
    min-height: 44px;
    letter-spacing: 0.08em;
  }
  .actions .request:hover {
    background: #2a200e;
  }
  .art {
    overflow: hidden;
    border: 1px solid #edc451;
    background: #080706;
  }
  .art img {
    width: 100%;
    height: auto;
  }
  @media (min-width: 901px) {
    .hero-kicker {
      display: block;
      margin-bottom: 22px;
      color: ${theme.colors.gold};
      font-size: 12px;
      line-height: 1.7;
      letter-spacing: 0.28em;
      text-transform: uppercase;
    }
    .hero-kicker::before {
      content: "Independent tattoo artist · Original artwork";
    }
    .art {
      position: relative;
      justify-self: center;
      width: 90%;
      overflow: visible;
      transform: rotate(-3deg);
      border: 2px solid rgba(237, 196, 81, 0.72);
    }
    .art::before {
      content: "";
      position: absolute;
      inset: -2px;
      border: 2px solid rgba(237, 196, 81, 0.55);
      transform: rotate(6deg);
      pointer-events: none;
    }
  }
  @media (max-width: 720px) {
    ${Container} {
      grid-template-columns: 1fr;
      gap: 22px;
    }
    h1 {
      font-size: clamp(40px, 10.4vw, 66px);
      margin-bottom: 13px;
    }
    .actions {
      margin-top: 15px;
      gap: 5px 16px;
    }
  }
  @media (max-width: 360px) {
    .actions {
      column-gap: 12px;
    }
    .actions .work-link {
      font-size: 13px;
    }
    .actions .request {
      font-size: 11px;
      padding-inline: 11px;
    }
  }
`;
