// Fetches real public GitHub numbers and writes profile/data/github.json.
// Run with GITHUB_TOKEN set (locally or by GitHub Actions). Without a token,
// it prints a message and exits cleanly so render.mjs falls back to sample data.

import { mkdir, writeFile } from 'node:fs/promises';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const config = JSON.parse(await readFile(join(root, 'profile', 'config.json'), 'utf8'));
const token = process.env.GITHUB_TOKEN;

if (!token) {
  console.log('No GITHUB_TOKEN found. Skipping fetch; cards will use sample data.');
  process.exit(0);
}

const query = `
query ProfileData($login: String!) {
  user(login: $login) {
    login
    followers { totalCount }
    repositories(first: 100, ownerAffiliations: OWNER, orderBy: { field: UPDATED_AT, direction: DESC }) {
      totalCount
      nodes {
        name
        stargazerCount
        isFork
        isArchived
        primaryLanguage { name }
        languages(first: 10, orderBy: { field: SIZE, direction: DESC }) {
          edges { size node { name } }
        }
      }
    }
    pullRequests(first: 1) { totalCount }
    issues(first: 1) { totalCount }
    contributionsCollection {
      totalCommitContributions
      totalPullRequestContributions
      totalIssueContributions
      contributionCalendar {
        totalContributions
        weeks {
          contributionDays {
            date
            contributionCount
          }
        }
      }
    }
  }
}
`;

function streaks(days) {
  let longest = 0;
  let longestStart = null;
  let longestEnd = null;
  let run = 0;
  let runStart = null;

  for (const day of days) {
    if (day.count > 0) {
      if (run === 0) runStart = day.date;
      run++;
      if (run > longest) {
        longest = run;
        longestStart = runStart;
        longestEnd = day.date;
      }
    } else {
      run = 0;
      runStart = null;
    }
  }

  let current = 0;
  let currentStart = null;
  for (let i = days.length - 1; i >= 0; i--) {
    if (days[i].count > 0) {
      if (current === 0) currentStart = days[i].date;
      current++;
    } else {
      break;
    }
  }

  return {
    longest,
    longestStart,
    longestEnd,
    current,
    currentStart,
  };
}

const res = await fetch('https://api.github.com/graphql', {
  method: 'POST',
  headers: {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
    'User-Agent': 'profile-cards',
  },
  body: JSON.stringify({ query, variables: { login: config.username } }),
});

if (!res.ok) {
  throw new Error(`GitHub GraphQL HTTP ${res.status}: ${await res.text()}`);
}

const json = await res.json();
if (json.errors?.length) {
  throw new Error('GitHub GraphQL errors: ' + json.errors.map((e) => e.message).join('; '));
}

const user = json.data?.user;
if (!user) {
  throw new Error(`GitHub user "${config.username}" was not found.`);
}

const repos = user.repositories.nodes.filter((r) => !r.isFork && !r.isArchived);
const calendar = user.contributionsCollection.contributionCalendar;
const days = calendar.weeks.flatMap((w) =>
  w.contributionDays.map((d) => ({ date: d.date, count: d.contributionCount }))
);

const languageBytes = new Map();
for (const repo of repos) {
  for (const edge of repo.languages.edges) {
    const name = edge.node.name;
    languageBytes.set(name, (languageBytes.get(name) || 0) + edge.size);
  }
}
const totalBytes = [...languageBytes.values()].reduce((a, b) => a + b, 0) || 1;
const languages = [...languageBytes.entries()]
  .sort((a, b) => b[1] - a[1])
  .slice(0, 8)
  .map(([name, bytes]) => ({ name, percent: (bytes / totalBytes) * 100 }));

const data = {
  generatedAt: new Date().toISOString(),
  username: user.login,
  followers: user.followers.totalCount,
  commits: user.contributionsCollection.totalCommitContributions,
  prs: user.pullRequests.totalCount,
  issues: user.issues.totalCount,
  stars: repos.reduce((sum, r) => sum + r.stargazerCount, 0),
  repos: user.repositories.totalCount,
  totalContributions: calendar.totalContributions,
  days,
  streaks: streaks(days),
  languages,
};

const outDir = join(root, 'profile', 'data');
await mkdir(outDir, { recursive: true });
await writeFile(join(outDir, 'github.json'), JSON.stringify(data, null, 2) + '\n');
console.log(
  `Fetched ${data.totalContributions} contributions, ${data.stars} stars, ${data.repos} repos.`
);
