package com.portfolio.nl2sql.dataset;

import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.annotation.EnableScheduling;

/** Enables @Scheduled so DynamicDatasetRegistry can drop expired csv_* tables. */
@Configuration
@EnableScheduling
public class DatasetSchedulingConfig {
}
