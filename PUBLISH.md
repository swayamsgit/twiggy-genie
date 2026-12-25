# Publish this repo

The repository is already committed on branch `main` with a clean history. Two ways
to put it on GitHub under `swayamsgit`, public:

## With the GitHub CLI

```bash
gh repo create swayamsgit/twiggy-genie --public --source=. --remote=origin --push
```

## Without it

1. Create an empty public repo named `twiggy-genie` at https://github.com/new (no
   README, no .gitignore, no licence, so nothing conflicts).
2. Then:

```bash
git remote add origin https://github.com/swayamsgit/twiggy-genie.git
git branch -M main
git push -u origin main
```

The default branch already carries the README, ARCHITECTURE.md, INTEGRATION.md, the
eval harness with `eval/results.json`, the tests, the Worker source and both front ends.

Nothing in the tree is a secret: the API keys are Worker secrets, and the code reads
them from the environment.
