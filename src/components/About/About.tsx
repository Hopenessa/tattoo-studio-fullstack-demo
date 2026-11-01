import { Section } from "./About.styles";
import { Container, Eyebrow, Title } from "../Shared";

export function About() {
  return (
    <Section id="about">
      <Container>
        <div className="portrait">
          <img
            src="images/artist.webp"
            alt="Portrait of tattoo artist Demo Artist"
            width="1164"
            height="1247"
            loading="lazy"
          />
        </div>
        <div>
          <Eyebrow>02 / The artist</Eyebrow>
          <Title className="about-title">
            <span className="more">More</span>
            <br />
            <span className="than">Than Tattoos</span>
          </Title>
          <p className="copy">
            Hello, my name is Demo Artist! I am the owner and artist of Demo
            Tattoo Studio. I’ve been in the industry for 6 years, specializing
            in gothic illustrative tattoos. I enjoy bringing my love of all
            things strange and beautiful to my work. I’m excited to hear your
            ideas and create something you’ll love wearing for eternity.
          </p>
          <p className="signature">Demo Artist</p>
        </div>
      </Container>
    </Section>
  );
}
