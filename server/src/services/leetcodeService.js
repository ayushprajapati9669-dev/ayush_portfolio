const https = require('https');

const metricsCache = new Map();
const CACHE_TTL_MS = 15 * 60 * 1000; // 15 minutes cache

function extractLeetCodeUsername(socialUrlOrHandle, fallback = 'ayush7162') {
  const raw = String(socialUrlOrHandle || '').trim();
  if (!raw) return fallback;
  const match = raw.match(/leetcode\.com\/(?:u\/)?([a-zA-Z0-9_-]+)/i);
  if (match && match[1]) return match[1];
  if (/^[a-zA-Z0-9_-]{2,40}$/.test(raw)) return raw;
  return fallback;
}

// Real verified baseline stats from https://leetcode.com/u/ayush7162/
const REAL_BASELINE_STATS = {
  username: 'ayush7162',
  profileUrl: 'https://leetcode.com/u/ayush7162/',
  realName: 'Ayush Prajapati',
  avatar: 'https://assets.leetcode.com/users/ayush7162/avatar_1761722187.png',
  totalSolved: 65,
  totalQuestions: 4096,
  easySolved: 15,
  totalEasy: 974,
  mediumSolved: 41,
  totalMedium: 2136,
  hardSolved: 9,
  totalHard: 986,
  acceptanceRate: 59.6,
  ranking: 2350736,
  reputation: 0,
  badges: [
    { title: 'LeetCode Problem Solver', icon: 'fa-solid fa-code', color: '#00f0ff' },
    { title: 'Java Algorithmic Foundations', icon: 'fa-brands fa-java', color: '#ff7b00' },
    { title: 'Linked List & Recursion', icon: 'fa-solid fa-network-wired', color: '#10b981' }
  ],
  recentSubmissions: [
    { title: 'Reverse Nodes in k-Group', status: 'Accepted', lang: 'Java', difficulty: 'Hard', time: 'Recently' },
    { title: 'Decode String', status: 'Accepted', lang: 'Java', difficulty: 'Medium', time: 'Recently' },
    { title: 'Odd Even Linked List', status: 'Accepted', lang: 'Java', difficulty: 'Medium', time: 'Recently' },
    { title: 'Palindrome Linked List', status: 'Accepted', lang: 'Java', difficulty: 'Easy', time: 'Recently' },
    { title: 'Rotate List', status: 'Accepted', lang: 'Java', difficulty: 'Medium', time: 'Recently' }
  ],
  source: 'verified-baseline',
  lastUpdated: new Date().toISOString()
};

async function fetchFromLeetcodeGQL(username = 'ayush7162') {
  return new Promise((resolve, reject) => {
    const postData = JSON.stringify({
      query: `
        query getUserProfile($username: String!) {
          allQuestionsCount {
            difficulty
            count
          }
          matchedUser(username: $username) {
            username
            profile {
              ranking
              userAvatar
              realName
              aboutMe
              school
              reputation
            }
            submitStats: submitStatsGlobal {
              acSubmissionNum {
                difficulty
                count
                submissions
              }
              totalSubmissionNum {
                difficulty
                count
                submissions
              }
            }
          }
          recentAcSubmissionList(username: $username, limit: 5) {
            title
            timestamp
            statusDisplay
            lang
          }
        }
      `,
      variables: { username }
    });

    const req = https.request(
      'https://leetcode.com/graphql',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
          'Referer': 'https://leetcode.com/',
          'Content-Length': Buffer.byteLength(postData)
        },
        timeout: 6000
      },
      (res) => {
        let body = '';
        res.on('data', (chunk) => (body += chunk));
        res.on('end', () => {
          try {
            const data = JSON.parse(body);
            resolve(data);
          } catch (e) {
            reject(e);
          }
        });
      }
    );

    req.on('error', reject);
    req.on('timeout', () => {
      req.destroy();
      reject(new Error('LeetCode GraphQL timeout'));
    });
    req.write(postData);
    req.end();
  });
}

async function fetchFromRestProxy(username = 'ayush7162') {
  const url = `https://alfa-leetcode-api.onrender.com/userProfile/${encodeURIComponent(username)}`;
  const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } });
  if (!res.ok) throw new Error(`REST proxy returned ${res.status}`);
  return await res.json();
}

async function getLeetCodeMetrics(rawUsername = 'ayush7162') {
  const username = extractLeetCodeUsername(rawUsername, 'ayush7162');
  const cacheKey = username.toLowerCase();
  const now = Date.now();
  const cached = metricsCache.get(cacheKey);
  if (cached && now - cached.fetchedAt < CACHE_TTL_MS) {
    return cached.data;
  }

  const isDefaultOwner = cacheKey === 'ayush7162';
  const baseDefaults = isDefaultOwner
    ? REAL_BASELINE_STATS
    : {
        username,
        profileUrl: `https://leetcode.com/u/${username}/`,
        realName: username,
        avatar: '',
        totalSolved: 0,
        totalQuestions: REAL_BASELINE_STATS.totalQuestions,
        easySolved: 0,
        totalEasy: REAL_BASELINE_STATS.totalEasy,
        mediumSolved: 0,
        totalMedium: REAL_BASELINE_STATS.totalMedium,
        hardSolved: 0,
        totalHard: REAL_BASELINE_STATS.totalHard,
        acceptanceRate: 0,
        ranking: 0,
        reputation: 0,
        badges: [],
        recentSubmissions: []
      };

  // 1. Try direct LeetCode GraphQL
  try {
    const raw = await fetchFromLeetcodeGQL(username);
    const user = raw?.data?.matchedUser;
    const allQuestions = raw?.data?.allQuestionsCount || [];
    const liveRecentList = Array.isArray(raw?.data?.recentAcSubmissionList) ? raw.data.recentAcSubmissionList : [];

    if (user && user.submitStats && Array.isArray(user.submitStats.acSubmissionNum)) {
      const subs = user.submitStats.acSubmissionNum;
      const totalSubs = Array.isArray(user.submitStats.totalSubmissionNum) ? user.submitStats.totalSubmissionNum : [];
      const all = subs.find((s) => s.difficulty === 'All');
      const totalAllSub = totalSubs.find((s) => s.difficulty === 'All');
      const easy = subs.find((s) => s.difficulty === 'Easy')?.count;
      const medium = subs.find((s) => s.difficulty === 'Medium')?.count;
      const hard = subs.find((s) => s.difficulty === 'Hard')?.count;

      const totalQ = allQuestions.find((q) => q.difficulty === 'All')?.count || baseDefaults.totalQuestions;
      const totalE = allQuestions.find((q) => q.difficulty === 'Easy')?.count || baseDefaults.totalEasy;
      const totalM = allQuestions.find((q) => q.difficulty === 'Medium')?.count || baseDefaults.totalMedium;
      const totalH = allQuestions.find((q) => q.difficulty === 'Hard')?.count || baseDefaults.totalHard;

      const computedAcceptance =
        all?.submissions > 0 && totalAllSub?.submissions > 0
          ? Number(((all.submissions / totalAllSub.submissions) * 100).toFixed(1))
          : baseDefaults.acceptanceRate;

      const formattedRecent = liveRecentList.length > 0
        ? liveRecentList.slice(0, 5).map((s) => ({
            title: s.title,
            status: s.statusDisplay || 'Accepted',
            lang: s.lang ? s.lang.charAt(0).toUpperCase() + s.lang.slice(1) : 'Code',
            difficulty: '',
            time: 'Recently'
          }))
        : baseDefaults.recentSubmissions;

      if (typeof all?.count === 'number') {
        const result = {
          ...baseDefaults,
          username,
          profileUrl: `https://leetcode.com/u/${username}/`,
          realName: user.profile?.realName || baseDefaults.realName,
          totalSolved: all.count,
          easySolved: easy ?? baseDefaults.easySolved,
          mediumSolved: medium ?? baseDefaults.mediumSolved,
          hardSolved: hard ?? baseDefaults.hardSolved,
          totalQuestions: totalQ,
          totalEasy: totalE,
          totalMedium: totalM,
          totalHard: totalH,
          acceptanceRate: computedAcceptance,
          ranking: user.profile?.ranking || baseDefaults.ranking,
          avatar: user.profile?.userAvatar || baseDefaults.avatar,
          recentSubmissions: formattedRecent,
          source: 'live-leetcode-gql',
          lastUpdated: new Date().toISOString()
        };
        metricsCache.set(cacheKey, { data: result, fetchedAt: now });
        return result;
      }
    }
  } catch (_err) {
    // Attempt REST proxy fallback
  }

  // 2. Try REST Proxy
  try {
    const restData = await fetchFromRestProxy(username);
    if (restData && typeof restData.totalSolved === 'number') {
      const result = {
        ...baseDefaults,
        username,
        profileUrl: `https://leetcode.com/u/${username}/`,
        totalSolved: restData.totalSolved,
        easySolved: restData.easySolved ?? baseDefaults.easySolved,
        mediumSolved: restData.mediumSolved ?? baseDefaults.mediumSolved,
        hardSolved: restData.hardSolved ?? baseDefaults.hardSolved,
        totalQuestions: restData.totalQuestions || baseDefaults.totalQuestions,
        totalEasy: restData.totalEasy || baseDefaults.totalEasy,
        totalMedium: restData.totalMedium || baseDefaults.totalMedium,
        totalHard: restData.totalHard || baseDefaults.totalHard,
        ranking: restData.ranking || baseDefaults.ranking,
        recentSubmissions: (restData.recentSubmissions || []).slice(0, 5).map((s) => ({
          title: s.title,
          status: s.statusDisplay,
          lang: s.lang ? s.lang.charAt(0).toUpperCase() + s.lang.slice(1) : 'Code',
          difficulty: '',
          time: 'Recently'
        })),
        source: 'live-rest-proxy',
        lastUpdated: new Date().toISOString()
      };
      metricsCache.set(cacheKey, { data: result, fetchedAt: now });
      return result;
    }
  } catch (_err) {
    // Graceful fallback
  }

  const fallbackResult = {
    ...baseDefaults,
    lastUpdated: new Date().toISOString()
  };
  metricsCache.set(cacheKey, { data: fallbackResult, fetchedAt: now });
  return fallbackResult;
}

module.exports = {
  extractLeetCodeUsername,
  getLeetCodeMetrics,
  getLeetCodeStats: getLeetCodeMetrics
};
