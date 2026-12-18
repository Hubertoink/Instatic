# Hochstaett deployment fork

This fork preserves the locally tested CMS customizations used by the Hochstaett site.

- Fork: https://github.com/Hubertoink/Instatic
- Upstream: https://github.com/CoreBunch/Instatic
- Initial integration branch: `feat/hochstaett-deployment-baseline`
- Upstream base: `337b8c59` (includes Instatic `v1.0.0`, `ad68a001`)

## Instatic 1.0.0 integration

The fork retains its three additional migrations and applies the upstream
migrations through `053_plugin_member_sign_in_requests`. The bridge tests
exercise upgrades from fork 0.0.21, fork 0.0.24 and official 0.0.24.

- The new publish date controls set `publishedAt`. A post with an empty
  `date` cell takes the effective publish date on first publication.
  Existing editorial dates and pinned flags stay intact.
- Write and Live share the same body schema. Both retain text presets,
  alignment, captions and media downloads alongside Markdown link titles.
- Nested relation loops follow the same preview permissions as row loops.
  Repeater fields remain available in the binding picker.
- Desktop Workspace has its own version. Its build consumes the matching
  1.0.0 server archive and verifies the checksum before bundling it.

Before deploying, back up the database, uploads and encryption key together.
Review the [1.0 release notes](../../CHANGELOG.md) for role permissions and
private form attachments. Check outbound mail before relying on invitation
and password reset emails.

## Upstream 0.0.21 integration

The fork retains its publication-date migrations (`031_posts_publication_date`
and `032_posts_publication_date_from_body`) and pinned-post migration
(`033_post_type_pinned`). Upstream's `031_data_tables_created_by_plugin` is
appended unchanged in both database dialects. Migration tracking uses the full
ID, not its numeric prefix; do not rename existing IDs or replay their SQL.
This preserves upgrade history and adds the nullable plugin-owner column.

Content AI tools retain repeater field descriptions while enforcing the shared
table and row authorization rules introduced by upstream.

Remote MCP OAuth requires `PUBLIC_ORIGIN` to match the installation's public
HTTPS origin. Check this setting before deploying the new image. Local loopback
development remains supported without it. Test upgrades against a database copy
and retain the matching database and uploads backup before deployment.

## Source and runtime data

Git contains application code, tests and documentation. Website content lives in
the CMS database and uploads volume. Database files, uploaded media, backups,
environment files and secret keys are not deployment source and must be
transferred separately through a private backup/restore process.

The integration branch includes relation/repeater loops, preview improvements,
publication-date handling, animation presets, and content image sizing,
lightbox and link insertion. Review these local changes through the fork's draft
pull request before merging; the integration branch is not a production release.

## Git remotes

`origin` points to this fork; `upstream` points to CoreBunch. Feature branches
and pull requests belong to the fork unless a contribution to CoreBunch is
explicitly intended.

```sh
git clone https://github.com/Hubertoink/Instatic.git
cd Instatic
git remote add upstream https://github.com/CoreBunch/Instatic.git
git switch main
```

Fetch upstream updates and integrate them on a separate review branch. Do not
reset the fork to upstream when preserving these customizations.

## Container handoff

Build the image from the reviewed fork commit:

```sh
docker build -t instatic-hochstaett:staging .
```

The fork image workflow, `.github/workflows/fork-image.yml`, builds Linux amd64
images on pushes to `main` and `chore/mittwald-staging`, and supports manual
dispatch after merging. Images are tagged
`ghcr.io/hubertoink/instatic:staging-<full-commit-sha>`. The Docker build runs
TypeScript checking and the production frontend build. It does not run tests
or lint; those remain separate verification steps.

The upstream release workflow still targets `ghcr.io/corebunch/instatic`;
do not create release tags to publish fork images. The fork workflow only
publishes images and does not change a running Mittwald container.

Mittwald needs an image available in a registry, persistent storage, HTTPS
routing and the application environment described in [docker-image.md](docker-image.md).
For a copy of the existing SQLite installation, preserve the data and uploads
volumes and its secret encryption key using [backup-restore.md](backup-restore.md).

Publishing inside a local CMS instance does not deploy that instance to Mittwald.
An online staging instance publishes to its own staging site.

## Validation at initial handoff

The production Docker build (TypeScript and Vite), ESLint, targeted content tests,
and desktop/mobile lightbox checks passed locally. The full Windows test run
was not green; unrelated architecture, platform and UI failures remain for
review. Consult the draft pull request for the handoff results.
