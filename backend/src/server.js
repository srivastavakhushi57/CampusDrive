// Load environment variables FIRST
require('dotenv').config();

const express = require('express');
const cors = require('cors');
const supabase = require('./config/supabase');
const filesRouter = require('./routes/files');

const app = express();

// Middleware
app.use(cors());
app.use(express.json());
app.use('/api/files', filesRouter);
app.use('/api', filesRouter);
app.use('/', filesRouter);

// Home route
app.get('/', (req, res) => {
    res.json({
        message: 'Welcome to CampusDrive API!',
        status: 'Running successfully'
    });
});

// Health check route
app.get('/health', (req, res) => {
    res.status(200).json({
        roll_no: process.env.ROLL_NO || 'YOUR_ROLL_NUMBER',
        problem: 3,
        commit: process.env.COMMIT_HASH || 'development'
    });
});

// Supabase connection test
app.get('/api/health/supabase', async (req, res) => {
    try {
        const { error } = await supabase
            .from('tenants')
            .select('id')
            .limit(1);

        if (error) {
            throw error;
        }

        res.json({
            message: 'Supabase connected successfully!',
            status: 'Connected'
        });

    } catch (error) {
        console.error('Supabase Error:', error.message);

        res.status(500).json({
            message: 'Supabase connection failed',
            error: error.message
        });
    }
});

// Server port
const PORT = process.env.PORT || 5000;

// Start server LAST
app.listen(PORT, () => {
    console.log(`CampusDrive backend running on port ${PORT}`);
});
