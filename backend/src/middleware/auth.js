
const { createClient } = require('@supabase/supabase-js');

async function authenticateUser(req, res, next) {
    try {
        const authHeader = req.headers.authorization;

        if (!authHeader || !authHeader.startsWith('Bearer ')) {
            return res.status(401).json({
                error: 'Authorization token is required'
            });
        }

        const token = authHeader.split(' ')[1];

        const supabase = createClient(
            process.env.SUPABASE_URL,
            process.env.SUPABASE_ANON_KEY,
            {
                auth: {
                    persistSession: false,
                    autoRefreshToken: false
                },
                global: {
                    headers: {
                        Authorization: `Bearer ${token}`
                    }
                }
            }
        );

        const { data, error } = await supabase.auth.getUser(token);

        if (error || !data.user) {
            return res.status(401).json({
                error: 'Invalid or expired token'
            });
        }

        req.user = data.user;
        req.supabase = supabase;

        next();
    } catch (error) {
        console.error('Authentication error:', error.message);

        return res.status(500).json({
            error: 'Authentication failed'
        });
    }
}

module.exports = authenticateUser;
