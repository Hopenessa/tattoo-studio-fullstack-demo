import { Section } from "./Contact.styles";
import { artist } from "../../data/portfolio";
import { Button, Container, Eyebrow, Title } from "../Shared";
import { ContactIcon } from "../ContactIcon";

export function Contact({ onBook }: { onBook: () => void }) {
  return (
    <Section id="contact">
      <Container>
        <div>
          <Eyebrow>04 / Booking information</Eyebrow>
          <Title>Plan your tattoo</Title>
          <p className="description">
            Try a consultation or session request. All booking and messaging
            activity stays in this local demo.
          </p>
          <Button as="button" type="button" onClick={onBook}>
            Consultation & session requests
          </Button>
        </div>
        <div className="details">
          <p className="contact-row">
            <a href={artist.instagram} aria-label="Demo Artist on Instagram">
              <ContactIcon kind="instagram" />
              <span>{artist.instagramHandle}</span>
            </a>
          </p>
          <p className="contact-row">
            <ContactIcon kind="phone" />
            <a href={"tel:" + artist.phoneHref}>{artist.phone}</a>
          </p>
          <p className="contact-row">
            <ContactIcon kind="email" />
            <a href={"mailto:" + artist.email}>{artist.email}</a>
          </p>
          <p className="contact-row">
            <ContactIcon kind="location" />
            <span>
              {artist.location.city}, {artist.location.state} · By appointment
              only
            </span>
          </p>
        </div>
      </Container>
    </Section>
  );
}
