import fetch from 'node-fetch';

const AUTH_URL = 'https://ep-cold-butterfly-aeln5dtt.neonauth.c-2.us-east-2.aws.neon.tech/neondb/auth';

async function testSignup() {
  const email = `test_${Date.now()}@example.com`;
  const password = 'Password123!';
  const name = 'TestUser';

  console.log(`Testing signup against: ${AUTH_URL}`);
  console.log(`Email: ${email}`);

  try {
    const response = await fetch(`${AUTH_URL}/sign-up/email`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Origin': 'http://localhost:5173',
      },
      body: JSON.stringify({
        email,
        password,
        name,
      }),
    });

    console.log(`Status: ${response.status} ${response.statusText}`);
    
    const text = await response.text();
    console.log('Response Body:', text);

    if (!response.ok) {
        console.error("Request failed.");
    } else {
        console.log("Request succeeded (API level).");
    }

  } catch (error) {
    console.error('Fetch error:', error);
  }
}

testSignup();
