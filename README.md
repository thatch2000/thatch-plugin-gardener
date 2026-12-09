<!--
SPDX-FileCopyrightText: Malte Janduda
SPDX-License-Identifier: Apache-2.0
-->

# The Gardener plugin for Thatch

What [Thatch](https://github.com/thatch2000/thatch) knows about
[Gardener](https://gardener.cloud), kept out of Thatch's core (Thatch's
ADR 0008): a garden as Gardener means it, with projects, shoots, seeds and
cloud profiles. It is active in a window whose cluster serves
`core.gardener.cloud` or `security.gardener.cloud`, that is, a garden's
virtual cluster, reached with a kubeconfig for the garden.

## What it brings

- **The Gardener perspective** (Thatch's ADR 0011): pick it with the
  switcher top left, where Thatch's name is. Its sidebar has Overview,
  Shoots, Need attention, Hibernated; the project's Credentials, Secret
  bindings, Service accounts and Projects; the garden's Seeds and Cloud
  profiles; and the two flows below.
- **The project is the namespace.** A project's shoots live in its
  namespace `garden-<project>`, and the namespace picker is labelled
  *Project*. If you may list projects you see them all; otherwise you
  see the namespaces with shoots, or your context's namespace.
- **Overview** of a project:
  - its shoots by state (healthy, progressing, errors, hibernated);
  - what needs attention: a failed or erroring last operation, a false
    or unknown condition, unmet constraints (maintenance preconditions,
    hibernation, CA validity), a rotation waiting to be completed;
  - what comes up in the next three days: maintenance windows, scheduled
    hibernations and wake-ups, grouped by time;
  - each shoot's Kubernetes version against its cloud profile, with when
    it expires and the update it can take;
  - recent operations and recent activity.
- **Shoots**, as a list with:
  - their state (status in words);
  - purpose;
  - infrastructure and region;
  - Kubernetes version, with ↑ when an update is available;
  - workers (min–max and machine types);
  - hibernation schedule;
  - last operation with its progress;
  - health;
  - age, and who created them.
- **A shoot's page**, with these tabs:
  - *Overview*: the last operation and its errors, with what an error
    code means; the five health conditions; constraints; the cluster's
    facts.
  - *Workers*: each pool, its machine, image, zones, volume and range.
  - *Maintenance & hibernation*: the window and its next time in your
    time zone, auto-update, the hibernation schedules in words, and the
    credentials rotations.
  - *Extensions*: the ones it asks for, the ones Gardener enables, the
    ones that run it, add-ons and system components.
  - *Networking*: its networks, DNS, its advertised addresses, the
    infrastructure's zones.
  - *Access*: open the shoot in Thatch (below), or get a viewer or admin
    kubeconfig from Gardener for other tools, valid for ten minutes, never
    kept, and copied with Thatch's clipboard.
  - *Timeline*: Thatch's timeline, with a profile for shoots.
  - *Events* and *YAML*.
- **Actions** on a shoot: Hibernate or Wake up, Reconcile, and Retry
  (after a failure) in the page's head, the others in its ⋯ menu,
  Delete apart and red. Each one explains what it does, checks your
  rights and the shoot's state, does a dry run on the server, shows the
  diff, asks you to confirm, and then follows the result:
  - *Hibernate*, *Wake up*;
  - *Reconcile* (`gardener.cloud/operation=reconcile`);
  - *Retry failed operation*;
  - *Run maintenance now* (`gardener.cloud/operation=maintain`), instead
    of in its window;
  - *Rotate credentials…*, offering only the documented operations that
    fit the shoot's rotation state;
  - *Maintenance window…* to change the window and auto-update
    (`spec.maintenance`);
  - *Update Kubernetes…* to a later patch or the next minor version its
    cloud profile offers, checking health and maintenance preconditions
    first;
  - *Hibernation schedule…* and *Remove hibernation schedule*;
  - *Delete*, which needs you to type the shoot's name, then sets
    `confirmation.gardener.cloud/deletion=true` (a change with its own
    diff), then deletes the shoot. A shoot left with the confirmation
    shows a notice that offers to remove it
    (*Withdraw deletion confirmation*).
- **Flows**:
  - *Create a cluster*: project and name, cloud profile, credentials,
    region, zones and networking, Kubernetes version and machine image,
    maintenance window and an optional hibernation schedule, the first
    worker pool, then a summary, the server's dry run and its diff, the
    create, and following it until the shoot is created.
  - *Upgrade a cluster*: choose a shoot, then update its Kubernetes as
    above.
- **Projects** (members and their roles, its shoots, credentials and
  service accounts), **Credentials** (CredentialsBindings and
  SecretBindings), **Seeds** and **Cloud profiles** (versions with their
  classification and expiry, machine images), all read-only.

It never reads a Secret: credentials are shown by their bindings only.

## Opening a shoot in Thatch

*Open in Thatch (viewer)* and *(admin)*, on a shoot's overview and its
Access tab, add the shoot as a linked context (Thatch 0.4): it shows
under the garden's context on the start page, with its role. Thatch
asks you once, and keeps only the recipe: a `viewerkubeconfig` or
`adminkubeconfig` request through your garden context, made again
whenever the kubeconfig (valid for ten minutes) runs out. The plugin
may ask for exactly these two paths (`permissions.contexts.link`).

## Building and releasing

```sh
npm test         # the plugin's logic, its forms, the manifest, the package
npm run build    # dist/maltej.gardener-<version>.thatch
```

A `.thatch` package is a zip with `thatch-plugin.json` at its root and
the code its `main` names (`src/`). It is the same bytes wherever it is
built: its entries are stored, with a fixed time and mode, in code point
order. So the SHA-256 that `npm run build` prints is the same one the
release workflow prints and the marketplace entry pins. Install it in
Thatch with *Settings → Plugins → Install from file…*.

Pushing a tag `v<version>` (the manifest's version) builds the package
and attaches it, with its SHA-256, to the tag's GitHub release
(`.github/workflows/release.yml`). `plugins/maltej.gardener.json` in
[thatch2000/thatch-plugins](https://github.com/thatch2000/thatch-plugins) names
that asset's URL and SHA-256.

It needs Thatch 0.4.0 or later (`engines.thatch`): perspectives and
flows came with 0.3, linked contexts, forms from the cluster and
follow steps that wait for the change's own generation with 0.4.

To use it with Thatch's dev server, give the server this directory:

```sh
cd thatch
THATCH_DEV_PLUGINS=../thatch-plugin-gardener npm run dev   # then open /?grant
                                                           # (and &version=0.4.0 while Thatch is 0.3)
```

## Its code

`src/main.js` runs in a sandboxed frame of Thatch's, with no network.
It reaches the garden only through Thatch, and only as far as the
permissions you granted allow. It holds:

- the list's values;
- the views (health, last operation, workers, maintenance, extensions,
  networking, access, the overview's versions and upcoming events,
  project members, cloud profiles), in `src/views.js`;
- the forms of the flows and actions (`src/forms.js`), whose choices
  come from the cloud profiles, credentials and network extensions the
  garden has.

Gardener's rules (states, versions, maintenance times, hibernation
schedules, rotations) are in `src/gardener.js`. The infrastructure
configs of a new shoot are in `src/providers.js`. Everything else is the
manifest's data, drawn by Thatch.

The tests use synthetic objects only: the project `demo`, the shoots
`alpha` and `beta`, and `example.com`.

## Gardener's logo

`src/gardener.svg`, the plugin's icon, is the Gardener project's logo,
`logo/icon/color/gardener-brand-icon-color.svg` of
[gardener/gardener](https://github.com/gardener/gardener), unchanged:
Copyright Contributors to the Gardener project, Apache-2.0. It is shown
to say that this plugin is for Gardener; the plugin is not the Gardener
project's.
