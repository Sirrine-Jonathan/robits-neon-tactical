import fetch from 'node-fetch';

const NETLIFY_DEV_URL = 'http://localhost:8888';

async function runSanityCheck() {
    console.log('--- Netlify Functions Sanity Check ---');
    console.log(`Checking ${NETLIFY_DEV_URL}...`);

    try {
        // Test 1: test-hello.js
        console.log('\n[Test 1] Pinging test-hello...');
        const helloResponse = await fetch(`${NETLIFY_DEV_URL}/.netlify/functions/test-hello`);
        if (helloResponse.ok) {
            const data = await helloResponse.json() as { message: string };
            console.log('✅ Success:', data.message);
        } else {
            console.log('❌ Failed with status:', helloResponse.status);
        }

        // Test 2: health-check.ts
        console.log('\n[Test 2] Pinging health-check...');
        const healthResponse = await fetch(`${NETLIFY_DEV_URL}/.netlify/functions/health-check`);
        if (healthResponse.ok) {
            const data = await healthResponse.json() as any;
            console.log('✅ Success!');
            console.log('   Status:', data.status);
            console.log('   Database:', data.database);
            console.log('   Environment:', JSON.stringify(data.environment, null, 2));
        } else {
            console.log('❌ Failed with status:', healthResponse.status);
            try {
                const errorData = await healthResponse.json() as any;
                console.log('   Error Message:', errorData.message);
            } catch (e) {
                console.log('   Error:', await healthResponse.text());
            }
        }

    } catch (error) {
        if ((error as any).code === 'ECONNREFUSED') {
            console.error('\n❌ ERROR: Connection refused. Is "netlify dev" running on port 8888?');
        } else {
            console.error('\n❌ Unexpected error:', error);
        }
        process.exit(1);
    }

    console.log('\n--- Sanity Check Completed ---');
}

runSanityCheck();
