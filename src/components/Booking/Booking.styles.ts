import { styled } from "styled-components";

export const BookingDialog = styled.dialog`
  width: min(680px, 94vw);
  --booking-padding: clamp(22px, 4vw, 40px);
  padding: 0 var(--booking-padding) var(--booking-padding);
  max-height: min(90vh, calc(100dvh - 24px));
  overscroll-behavior: contain;
  scroll-padding-top: 85px;
  border-color: #8e7136;
  border-radius: 4px;
  .booking-heading {
    z-index: 1;
    position: sticky;
    top: 0;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 13px var(--booking-padding);
    margin: 0 calc(-1 * var(--booking-padding)) 15px;
    border-bottom: 1px solid #554632;
    background: #0c0c0c;
  }
  h2 {
    font-size: clamp(27px, 5vw, 40px);
    line-height: 1.08;
    margin: 0;
  }
  .close {
    display: grid;
    place-items: center;
    flex-shrink: 0;
    width: 44px;
    height: 44px;
    padding: 0;
    font-size: 24px;
  }
  .intro {
    color: #bcb7aa;
    margin: 0 0 20px;
  }
  .choices,
  .pair {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 12px;
  }
  button {
    float: none;
    margin: 0;
    border: 1px solid #716448;
    padding: 13px;
    border-radius: 2px;
  }
  button[aria-pressed="true"],
  button[type="submit"] {
    background: #edc451;
    color: #111;
    border-color: #edc451;
  }
  button:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
  label {
    display: grid;
    gap: 8px;
    margin-top: 20px;
    font-size: 14px;
    color: #eee6d2;
  }
  input,
  select,
  textarea {
    width: 100%;
    background: #171715;
    color: #eee;
    border: 1px solid #64583e;
    border-radius: 2px;
    padding: 12px;
    font: inherit;
    min-width: 0;
  }
  input:focus-visible,
  select:focus-visible,
  textarea:focus-visible {
    outline: 2px solid #edc451;
    outline-offset: 3px;
  }
  textarea {
    resize: vertical;
    min-height: 100px;
  }
  .notice {
    color: #bcb7aa;
    font-size: 13px;
    margin: 14px 0 20px;
  }
  .notice a {
    color: #edc451;
    text-decoration: underline;
    text-underline-offset: 3px;
  }
  .notice a:focus-visible {
    outline: 2px solid #edc451;
    outline-offset: 3px;
  }
  .error {
    color: #ffb3a5;
    margin: 16px 0;
  }
  .verification {
    margin: 20px 0;
    min-width: 0;
  }
  .success {
    padding: 32px 0;
  }
  .success h3 {
    font-size: 28px;
    color: #edc451;
  }
  @media (max-width: 540px) {
    --booking-padding: 14px;
    width: calc(100% - 12px);
    max-width: calc(100% - 12px);
    max-height: calc(100dvh - 12px);
    input,
    select,
    textarea {
      font-size: 16px;
    }
    button[type="submit"] {
      width: 100%;
    }
    .choices button {
      padding: 10px 5px;
      font-size: 13px;
    }
    .pair {
      grid-template-columns: 1fr;
      gap: 0;
    }
  }
`;
