import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';

const token = process.env.GITHUB_TOKEN?.trim();

if (!token) {
  console.log('GITHUB_TOKEN is unset. Keeping any existing profile/data/github.json.');
} else {
  await refreshProfile().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}

async function graphql(query, variables) {
  const response = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      'User-Agent': 'profile-cards',
    },
    body: JSON.stringify({ query, variables }),
    signal: AbortSignal.timeout(60_000),
  });

  if (!response.ok) {
    throw new Error(`GitHub GraphQL request failed (HTTP ${response.status}).`);
  }

  const { data, errors } = await response.json();
  if (errors?.length) {
    throw new Error(`GitHub GraphQL: ${errors.map((error) => error.message).join('; ')}`);
  }
  return data;
}

async function refreshProfile() {
  const config = JSON.parse(await readFile(new URL('./config.json', import.meta.url), 'utf8'));
  const username = config.username?.trim() || process.env.GITHUB_REPOSITORY_OWNER;

  if (!username) {
    console.log('No profile username is configured. Set username in profile/config.json.');
    return;
  }

  const { user } = await graphql(`
    query Profile($username: String!) {
      user(login: $username) {
        login
        avatarUrl(size: 512)
        followers { totalCount }
        contributionsCollection {
          totalCommitContributions
          totalPullRequestContributions
          totalIssueContributions
          contributionCalendar {
            totalContributions
            weeks { contributionDays { date contributionCount contributionLevel } }
          }
        }
      }
    }
  `, { username });

  if (!user) throw new Error(`GitHub user ${username} was not found.`);

  const levels = {
    NONE: 0,
    FIRST_QUARTILE: 1,
    SECOND_QUARTILE: 2,
    THIRD_QUARTILE: 3,
    FOURTH_QUARTILE: 4,
  };
  const contributions = user.contributionsCollection;
  const calendar = contributions.contributionCalendar.weeks.flatMap(({ contributionDays }) =>
    contributionDays.map(({ date, contributionCount, contributionLevel }) => ({
      date,
      count: contributionCount,
      level: levels[contributionLevel],
    })),
  );

  const { repos, stars, languages } = await fetchRepositories(user.login);
  const data = {
    username: user.login,
    avatarUrl: user.avatarUrl,
    totals: {
      commits: contributions.totalCommitContributions,
      pullRequests: contributions.totalPullRequestContributions,
      issues: contributions.totalIssueContributions,
      stars,
      repos,
      followers: user.followers.totalCount,
      contributions: contributions.contributionCalendar.totalContributions,
    },
    calendar,
    languages,
  };

  const directory = new URL('./data/', import.meta.url);
  await mkdir(directory, { recursive: true });
  const temporaryFile = new URL(`github-${randomUUID()}.json`, directory);
  try {
    await writeFile(temporaryFile, `${JSON.stringify(data, null, 2)}\n`);
    await rename(temporaryFile, new URL('github.json', directory));
  } finally {
    await rm(temporaryFile, { force: true });
  }
  console.log(`Saved GitHub data for ${user.login} to profile/data/github.json.`);
}

async function fetchRepositories(username) {
  const languageFields = `
    edges { size node { name color } }
    pageInfo { endCursor hasNextPage }
  `;
  const languagesByName = new Map();
  let repos = 0;
  let stars = 0;
  let cursor = null;

  do {
    const { user } = await graphql(`
      query Repositories($username: String!, $cursor: String) {
        user(login: $username) {
          repositories(first: 100, after: $cursor, ownerAffiliations: [OWNER], visibility: PUBLIC) {
            totalCount
            nodes { id isFork stargazerCount languages(first: 100) { ${languageFields} } }
            pageInfo { endCursor hasNextPage }
          }
        }
      }
    `, { username, cursor });
    const repositories = user.repositories;
    repos = repositories.totalCount;

    for (const repository of repositories.nodes) {
      stars += repository.stargazerCount;
      if (repository.isFork) continue;

      let languages = repository.languages;
      while (languages) {
        for (const { size, node } of languages.edges) {
          const language = languagesByName.get(node.name) ?? { name: node.name, color: node.color, bytes: 0 };
          language.bytes += size;
          languagesByName.set(node.name, language);
        }
        if (!languages.pageInfo.hasNextPage) break;

        const { node } = await graphql(`
          query MoreLanguages($id: ID!, $cursor: String!) {
            node(id: $id) {
              ... on Repository { languages(first: 100, after: $cursor) { ${languageFields} } }
            }
          }
        `, { id: repository.id, cursor: languages.pageInfo.endCursor });
        languages = node.languages;
      }
    }

    cursor = repositories.pageInfo.hasNextPage ? repositories.pageInfo.endCursor : null;
  } while (cursor);

  const languages = Array.from(languagesByName.values()).sort((a, b) => b.bytes - a.bytes || a.name.localeCompare(b.name));
  return { repos, stars, languages };
}
