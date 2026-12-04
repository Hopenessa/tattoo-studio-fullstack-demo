import { styled } from "styled-components";
import { theme } from "../../styles/theme";

export const Section = styled.section`
  padding: clamp(60px, 8vw, 100px) 0;

  .services {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: clamp(18px, 4vw, 48px);
    margin-top: 40px;
  }
  article {
    text-align: center;
  }
  article > svg {
    display: block;
    width: 64px;
    height: 64px;
    margin: 0 auto 21px;
    color: ${theme.colors.gold};
  }
  h3 {
    font:
      700 16px / 1.25 "Tinos",
      Georgia,
      serif;
    letter-spacing: 0.12em;
    text-transform: uppercase;
    color: #fff3da;
    margin: 0 0 12px;
  }
  article p {
    color: #e4d8c5;
    font-size: 15px;
    line-height: 1.6;
    max-width: 27ch;
    margin: 0 auto;
  }
  @media (max-width: 900px) {
    .services {
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 34px 22px;
    }
  }
  @media (max-width: 360px) {
    .services {
      column-gap: 13px;
    }
    article > svg {
      width: 52px;
      height: 52px;
    }
    h3 {
      font-size: 14px;
      letter-spacing: 0.07em;
    }
    article p {
      font-size: 14px;
    }
  }
`;
