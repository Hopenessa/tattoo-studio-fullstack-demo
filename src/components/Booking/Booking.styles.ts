import { styled } from "styled-components";

export const BookingDialog = styled.dialog`
  width: min(680px, 94vw);
  padding: clamp(22px, 4vw, 40px);
  border-color: #8e7136;
  border-radius: 4px;
  h2 {
    font-size: clamp(30px, 5vw, 42px);
    margin-bottom: 12px;
  }
  .close {
    float: none;
    position: absolute;
    right: 16px;
    top: 12px;
  }
  .intro {
    color: #bcb7aa;
    margin: 0 35px 24px 0;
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
    cursor: wait;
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
  @media (max-width: 480px) {
    .pair {
      grid-template-columns: 1fr;
      gap: 0;
    }
  }
`;
