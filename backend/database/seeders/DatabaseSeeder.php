<?php

namespace Database\Seeders;

use Illuminate\Database\Seeder;

class DatabaseSeeder extends Seeder
{
    /**
     * Seed the application's database.
     */
    public function run(): void
    {
        $this->call([
            SuperuserSeeder::class,
            AuthProviderSeeder::class,
            CommonsChannelSeeder::class,
            SpecialtyTemplateSeeder::class,
            GeneDrugInteractionSeeder::class,
            ClinicalDemoSeeder::class,
            SampleCaseSeeder::class,
            FusionWeightConfigSeeder::class,
            GoldenCohortSeeder::class,
        ]);
    }
}
