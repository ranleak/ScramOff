# Why this site exists (and what it refuses to be)

ScramOff is a working browser-based proxy published as a **protest site**, for
**educational purposes only**, and as a **temporary fix** — not a product, not a
service, and not a movement's permanent infrastructure. This document is the long
version of the position stated on the About page.

> This project was created in protest of invasive student surveillance, opaque EdTech
> monitoring practices, and unreliable blocking technologies imposed on students without
> meaningful transparency or control. Privacy is not inherently suspicious, and access to
> information should not be unnecessarily restricted.

---

## 1. What we are objecting to

### 1.1 Filtering that gets safety wrong

School filtering is category-based: a vendor maintains lists, a district picks
categories, and every student gets the result. In practice those categories sweep up
material that has nothing to do with risk — crisis and mental-health information,
trans and queer health resources, sex education, harm-reduction advice, peer-support
communities, research on sexuality or race — and label it `adult`, `unknown`, or
`proxy/anonymizer`.

The block page rarely says which category matched, which entity decided, or how to
appeal. A student looking for help is told the site is unavailable. That is not a
safety feature; it is an outage at the moment someone needed information most.

Filtering vendors, including **Lightspeed Systems**, are widely reported by students,
teachers and journalists to misclassify exactly these categories. ScramOff takes those
reports as its starting point. We are not claiming every block is malicious, and we are
not claiming schools should filter nothing: some filtering is legitimate, and some
material genuinely should not be served to children. The objection is to systems that
are **opaque, inaccurate and disproportionate**, imposed without meaningful transparency
or appeal.

### 1.2 It does not land evenly

Filtering and monitoring do not fall equally. Identity content is read as adult content;
community organising as activism or disorder; research on race, history and sexuality as
controversy. The students whose lives those topics describe meet the block page most
often — queer students, and Black and brown students especially — and keyword-based
alerting turns ordinary curiosity into an entry in a disciplinary file.

A filter that quietly removes the resources a queer student or a Black or brown student
needs is not protecting anyone. The chilling effect arrives before any consequence:
students stop searching, and the silence looks like compliance.

### 1.3 Surveillance as a default

Filtering appliances, browser extensions and device agents can record searches, page
titles, screenshots, and in some deployments keyword- or keystroke-level alerts to an
adult's dashboard. This generally happens without plain-language notice, meaningful
consent, retention limits, or any way for a student to see, correct or contest what was
recorded — at scale, on children, as a default.

That is a digital privacy rights problem before it is a technical one. It also teaches
students that being watched is the normal condition of learning, which is a durable harm
in its own right.

## 2. What this project refuses to be

### 2.1 No harm to a vendor's intellectual property

ScramOff is **not intended to harm the intellectual property of Lightspeed Systems or any
similar company.**

- No vendor code, binary, installer, configuration file, detection signature, filter
  category export or credential is included, inspected, extracted or redistributed here.
- Nothing in this repository reproduces proprietary functionality or attempts to
  reverse-engineer a product.
- Vendor names are used **descriptively**, to discuss publicly reported practices. They
  are the trademarks of their respective owners. ScramOff is not affiliated with,
  endorsed by, sponsored by, or acting on behalf of any vendor, district or school.
- ScramOff does not include vendor-specific bypass logic, signatures or fingerprints.
  The one evasion-adjacent feature is an **opt-in, off-by-default** low-observability
  profile (`STEALTH_MODE`) that changes only this deployment's own path, file and
  header names. It is general-purpose, targets no product, reproduces nothing
  proprietary, and is documented with hard limits in
  [LOW-OBSERVABILITY.md](LOW-OBSERVABILITY.md). The default build remains the
  transparent one.

### 2.2 Not a vehicle for illegal activity

ScramOff is **not meant to facilitate illegal activity, harassment, or the concealment of
wrongdoing**, and it must not be used that way.

- It does not hide that a connection happened: your network, your device and this proxy's
  operator can still see it (see [PRIVACY.md](PRIVACY.md)).
- It cannot make legal or policy decisions for you. Rules that apply to you still apply;
  this site exists to make those rules visible and contestable, not to argue they do not
  exist.
- It must not be used to obtain illegal material or to target other people. Doing so is
  outside the project's purpose and its license.

### 2.3 Not a browser, not a product, not permanent

ScramOff is **not a full browser** and does not replace one. It is a single page that
proxies a view: extensions, password managers, downloads, printing, native apps and many
accessibility tools live outside it.

It is **not a permanent solution** to surveillance or to bad filtering, and it should not
be deployed as if it were. It is a **temporary fix** and a teaching artefact, published
for **educational purposes only**, so that the mechanism — service worker interception,
rewriting, policy hooks — can be read, tested and argued about instead of believed.

Deployments are the operator's responsibility, including **taking them down once they
have served their purpose**. ScramOff is not a hosted service, has no roadmap to become
one, and collects nothing.

## 3. What "educational purposes only" means here

- The interesting parts are documented and tested: the build, the threat model, the
  privacy data map, the policy functions behind each switch, and an automated test
  suite that covers them.
- Using it is meant to teach what filtering and monitoring actually do to a request, so
  that a student, a teacher or a parent can make a concrete argument instead of a vague
  one.
- It is not a curriculum for circumvention: this repository contains no vendor-specific
  bypass techniques, no vendor signatures and no reverse-engineered detection logic.
  The opt-in low-observability profile is a general change to a deployment's own names,
  documented with hard limits and an explicit advisory, not an instructions-for-hiding
  manual. See [LOW-OBSERVABILITY.md](LOW-OBSERVABILITY.md).
- **Students:** do not use this to reach anything you would not want your school to see.
  If a block is wrong — a crisis line, a health resource, an identity resource — the
  answer is to challenge it with evidence, not to hide from it.
- If you are in crisis, do not wait on a filter. Contact your local emergency number, or
  in the United States call or text **988** (Suicide & Crisis Lifeline), and tell a
  trusted adult if you can.

## 4. If you disagree

Good — that is the point of publishing it. The code and the reasoning are both open:
open an issue with a source, a correction, or a better argument. If a statement here is
wrong about a vendor's behaviour, we would rather fix it than repeat it.
