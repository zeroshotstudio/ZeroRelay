# ZeroRelay Planning Pack — Manual Setup

These files were created in a cloud workspace but **never pushed** to GitHub (403 on `zeroshotstudio/ZeroRelay`).

## Option A — Apply one patch (fastest)

On a fresh clone of `https://github.com/zeroshotstudio/ZeroRelay`:

```bash
git clone https://github.com/zeroshotstudio/ZeroRelay.git
cd ZeroRelay
git checkout -b cursor/zerorelay-product-prd-a48f
# Copy zerorelay-planning-pack.patch into this directory, then:
git apply --check zerorelay-planning-pack.patch   # dry run
git apply zerorelay-planning-pack.patch
git add -A
git commit -m "docs: ZeroRelay PRD and planning pack"
git push -u origin cursor/zerorelay-product-prd-a48f
```

## Option B — Apply two commits (preserves history)

```bash
git clone https://github.com/zeroshotstudio/ZeroRelay.git
cd ZeroRelay
git checkout -b cursor/zerorelay-product-prd-a48f
git am /path/to/0001-*.patch /path/to/0002-*.patch
git push -u origin cursor/zerorelay-product-prd-a48f
```

## Option C — Copy files manually

Create these paths in your repo and paste contents from the matching files in this export folder:

```
ZeroRelay/
├── blackboard.md
└── docs/
    ├── prd/
    │   └── zerorelay-product-prd.md
    └── plans/
        ├── README.md
        ├── zerorelay-execution-handoff.md      ← START HERE after setup
        ├── zerorelay-phase-0-security-gtm-plan.md
        ├── zerorelay-cloud-implementation-plan.md
        ├── zerorelay-managed-stack-plan.md
        ├── zerorelay-analytics-schema.md
        └── show-hn-draft.md
```

Then:

```bash
git checkout -b cursor/zerorelay-product-prd-a48f
git add blackboard.md docs/prd docs/plans/README.md docs/plans/zerorelay-*.md docs/plans/show-hn-draft.md
git commit -m "docs: ZeroRelay PRD and planning pack"
git push -u origin cursor/zerorelay-product-prd-a48f
```

## Files in this export folder

| File | Purpose |
|------|---------|
| `MANUAL-SETUP.md` | This guide |
| `zerorelay-planning-pack.patch` | Single unified diff (2,149 lines added) |
| `0001-docs-add-comprehensive-ZeroRelay-product-PRD-v1.0.patch` | Commit 1 |
| `0002-docs-add-ZeroRelay-planning-pack-for-productization.patch` | Commit 2 |
| `files/` | Raw copies of all 9 files (same as patch) |

## After push — read order

1. `blackboard.md`
2. `docs/plans/zerorelay-execution-handoff.md`
3. `docs/prd/zerorelay-product-prd.md` (skim HTML comment at top)

## Base commit

Patches apply on top of GitHub `main` at:

```
e2f59ee feat(relay): harden production runtime and deploy path
```

If your `main` is ahead/behind, run `git apply --check` first.
