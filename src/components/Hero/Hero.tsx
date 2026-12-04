import { Section } from "./Hero.styles";
import { artist } from "../../data/portfolio";
import { Button, Container } from "../Shared";

export function Hero({ onBook }: { onBook: () => void }) {
  return (
    <Section id="home">
      <Container>
        <div className="hero-copy">
          <span className="hero-kicker" aria-hidden="true" />
          <h1>
            Demo Tattoo <span>Studio</span>
          </h1>
          <p className="intro">Gothic illustrative tattoos by {artist.name}</p>
          <p className="studio-note">
            {artist.location.city}, {artist.location.state} <span>·</span> By
            appointment only
          </p>
          <div className="actions">
            <Button className="work-link" href="#work">
              Explore the work <span aria-hidden="true">↓</span>
            </Button>
            <Button
              className="request"
              as="button"
              type="button"
              onClick={onBook}
            >
              Request a session
            </Button>
          </div>
        </div>
        <div className="art">
          <img
            src="images/main.webp"
            width="976"
            height="1255"
            alt="Black and grey tattoo featuring a female portrait, snakes and flowers"
            {...{ fetchpriority: "high" }}
          />
        </div>
      </Container>
    </Section>
  );
}
