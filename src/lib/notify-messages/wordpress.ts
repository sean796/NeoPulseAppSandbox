/** Notify copy: wordpress. */

export const NOTIFY_PLEASE_SELECT_A_CSV_FILE = "Please select a CSV file";
export const NOTIFY_SELECT_AT_LEAST_ONE_CLIENT_TO_ADD = "Select at least one client to add";
export const NOTIFY_REPORT_COPIED_TO_CLIPBOARD = "Report copied to clipboard";
export const NOTIFY_COPIED_TO_CLIPBOARD = "Copied to clipboard";
export const NOTIFY_COPIED = "Copied.";
export const NOTIFY_CLIPBOARD_UNAVAILABLE = "Clipboard unavailable.";
export const NOTIFY_COPIED_TO_CLIPBOARD_2 = "Copied to clipboard";
export const NOTIFY_SELECT_A_PAGE_FIRST = "Select a page first.";
export const NOTIFY_CHECKLIST_READY_REVIEW_AND_CLICK_CREATE_ = "Checklist ready, create plan";
export const NOTIFY_CHECKLIST_IS_EMPTY_OR_MISSING_PAGE_DATA = "Checklist is empty or missing page data.";
export const NOTIFY_CREATING_ELEMENTOR_PLAN_AND_UPDATING_PAG = "Creating Elementor plan and updating page";
export const NOTIFY_FAILED_TO_BUILD_LAYOUT_FROM_CHECKLIST_TR = "Layout build from checklist failed";
export const NOTIFY_PAGE_LAYOUT_UPDATED_SUCCESSFULLY = "Page layout updated successfully.";
export const NOTIFY_PASTE_YOUR_FUNCTIONS_PHP_CONTENT_FIRST = "Paste your functions.php content first.";
export const NOTIFY_INVALID_KEYWORD_SELECTED_PLEASE_TRY_AGAI = "Invalid keyword selected";
export const NOTIFY_OPENROUTER_API_KEY_IS_REQUIRED_SET_IT_IN = "OpenRouter key required";
export const NOTIFY_ENABLE_THIS_WORDPRESS_SITE_TO_ADD_MASTER = "Enable WP site for master instructions";
export const NOTIFY_CLEARED_MASTER_INSTRUCTIONS = "Cleared master instructions";
export const NOTIFY_URL_COPIED = "URL copied";
export const NOTIFY_SERVICE_AREA_KEYWORD_IS_REQUIRED_WHEN_GE = "Service area keyword required";
export const NOTIFY_SERVICE_AREA_SITEMAP_SCRAPING_HAD_ISSUES = "Service area scrape had issues";
export const NOTIFY_KEYWORD_ANALYSIS_HAD_ISSUES_CONTINUING_W = "Keyword analysis had issues";
export const NOTIFY_NO_BLOG_POSTS_WERE_GENERATED_PLEASE_TRY_ = "No blog posts generated";
export const NOTIFY_NO_TEMPLATES_TO_DOWNLOAD = "No templates to download";
export const NOTIFY_CSV_FILE_DOWNLOADED = "CSV file downloaded";
export const NOTIFY_SITE_CREDENTIALS_NOT_AVAILABLE = "Site credentials not available";
export const NOTIFY_FETCHING_POST_DATA = "Fetching post data";
export const NOTIFY_PASTE_OR_UPLOAD_A_TASK_LIST_FIRST = "Paste or upload a task list first.";
export const NOTIFY_NO_PENDING_TASKS_TO_FIX = "No pending tasks to fix.";
export const NOTIFY_SHEET_EXPORTED = "Sheet exported.";
export const NOTIFY_FETCHING_SERVICE_AREA_DATA = "Fetching service area data";
export const NOTIFY_SET_SITE_URL_WORDPRESS_REST_FIRST_THEN_T = "Set Site URL first, then match";
export const NOTIFY_SAVE_THE_PROPERTY_FIRST_SO_IT_HAS_A_STAB = "Save property for stable site id";
export const NOTIFY_SAVE_THE_PROPERTY_FIRST_SO_IT_HAS_A_STAB_2 = "Save property for stable site ID";
export const NOTIFY_SITE_ID_COPIED = "Site ID copied.";
export const NOTIFY_WORDPRESS_CREDENTIALS_MISSING_PLEASE_UPD = "WordPress credentials missing";
export const NOTIFY_NO_ENTITY_SITEMAP_CONFIGURED_PLEASE_SET_ = "No entity sitemap configured";
export const NOTIFY_NO_ENTITIES_FOUND_IN_ENTITY_SITEMAP = "No entities found in entity sitemap.";
export const NOTIFY_FETCHING_DATA = "Fetching data";
export const NOTIFY_SELECT_AT_LEAST_ONE_PENDING_ROW = "Select at least one pending row";
export const NOTIFY_PUBLISHED_SELECTED_POSTS_TO_WORDPRESS = "Published selected posts to WordPress";
export const NOTIFY_PUBLISHED_SELECTED_ENTITIES_TO_WORDPRESS = "Published selected entities to WordPress";
export const NOTIFY_NO_GMB_PERFORMANCE_DATA_RETURNED = "No GMB performance data returned";
export const NOTIFY_GMB_STATS_ADDED_TO_KNOWLEDGE_BASE = "GMB stats added to knowledge base";
export const NOTIFY_ADD_GA4_PROPERTY_ID_FOR_THIS_SITE_CLICK_ = "Add GA4 Property ID in Edit";
export const NOTIFY_ENTITY_POST_CREATED_DATE_MODIFIER = "Entity post created (date_modifier)";
export const NOTIFY_POST_CREATED_NO_DATE_MODIFIER = "Post created, no date_modifier";
export const NOTIFY_PROPERTY_DISABLED_ENABLE_IN_INTEGRATIONS = "Property disabled, enable in Integrations";
export const NOTIFY_ALL_VISIBLE_SITE_NAMES_ALREADY_MATCHED_G = "All sites matched GBP";
export const NOTIFY_FAILED_TO_CONTINUE_OPTIMIZATION_PLEASE_T = "Optimization continue failed";
export const NOTIFY_KEYWORD_SELECTION_CANCELLED = "Keyword selection cancelled";
export const NOTIFY_PLEASE_SELECT_A_POST_OR_ENTER_A_URL_TO_O = "Please select a post or enter a URL to optimize";
export const NOTIFY_SITE_CONNECTION_DELETED = "Site connection deleted";
export const NOTIFY_ENTER_A_SITE_NAME = "Enter a site name.";
export const NOTIFY_PLEASE_DETECT_SITEMAPS_FIRST_BEFORE_SCRA = "Please detect sitemaps first before scraping";
export const NOTIFY_INDEXING_SITEMAP = "Indexing sitemap";
export const NOTIFY_THIS_SITEMAP_IS_AN_INDEX_CONTAINS_OTHER_ = "Sitemap index, use child sitemaps";
export const NOTIFY_NO_URLS_FOUND_IN_THIS_SITEMAP_PLEASE_CHE = "No URLs in sitemap";
export const NOTIFY_PLEASE_DETECT_SITEMAPS_FIRST = "Please detect sitemaps first";
export const NOTIFY_COULD_NOT_RESOLVE_ANY_URLS_TO_WORDPRESS_ = "Could not resolve any URLs to WordPress posts";
export const NOTIFY_NO_POSTS_FOUND = "No posts found";
export const NOTIFY_ENTITY_SITEMAP_CLEARED = "Entity sitemap cleared";
export const NOTIFY_CLEAR_ENTITY_SITEMAP_IN_THE_SITEMAP_MENU = "Clear entity sitemap first";
export const NOTIFY_SITEMAP_INCLUDED_FOR_THIS_PROPERTY = "Sitemap included for this property";
export const NOTIFY_SITEMAP_EXCLUDED_FOR_THIS_PROPERTY = "Sitemap excluded for this property";
export const NOTIFY_SITEMAP_ADDED = "Sitemap added";
export const NOTIFY_ALREADY_IN_LIST = "Already in list";
export const NOTIFY_OPENROUTER_API_KEY_REQUIRED_IN_API_KEYS_ = "OpenRouter key required";
export const NOTIFY_OPENROUTER_API_KEY_NOT_FOUND_CONTENT_WIL = "OpenRouter key missing, no AI summary";
export const NOTIFY_NO_URLS_COULD_BE_ADDED_TO_KNOWLEDGE_BASE = "No URLs could be added to knowledge base.";

export function notifyLoadedXClientsXRowSSkipped(parsedLength: string | number, skipped: string | number): string {
  return `Loaded ${parsedLength} clients. ${skipped} row(s) skipped.`;
}

export function notifyLoadedXClients(parsedLength: string | number): string {
  return `Loaded ${parsedLength} clients`;
}

export function notifyAddedXClientS(approvedlistLength: string | number): string {
  return `Added ${approvedlistLength} client(s)`;
}

export function notifyDownloadingXFiles(fileCount: string | number): string {
  return `Downloading ${fileCount} files`;
}

export function notifyXDocIsNotSupportedSaveAsDocxOrT(fileName: string | number): string {
  return `${fileName}: .doc is not supported. Save as .docx or .txt.`;
}

export function notifyXUseTxtMdDocxOrPdf(fileName: string | number): string {
  return `${fileName}: use .txt, .md, .docx, or .pdf`;
}

export function notifyXHadNoExtractableText(fileName: string | number): string {
  return `${fileName} had no extractable text.`;
}

export function notifyExtractingNestedTriplesFromX(fileName: string | number): string {
  return `Extracting nested triples from ${fileName}`;
}

export function notifyXSummaryWasEmptyTryAgainOrUseAD(fileName: string | number): string {
  return `${fileName}: summary was empty. Try again or use a different model.`;
}

export function notifyAddedXFileSAsNestedTriples(addedLength: string | number): string {
  return `Added ${addedLength} file(s) as nested triples`;
}

export function notifyStep1XAnalyzingWordpressBlogPosts(totalSteps: string | number, sitemapUrl: string | number): string {
  return `Step 1/${totalSteps}: Analyzing WordPress blog posts from ${sitemapUrl}`;
}

export function notifyStep1XCompleteAnalyzedXBlogPostP(totalSteps: string | number, pageCount: string | number): string {
  return `Analyzed ${pageCount} blog post pages (step 1 of ${totalSteps})`;
}

export function notifyStepXXScrapingServiceAreaSitemapF(hasblogposts1a1: string | number, totalSteps: string | number, serviceAreaSitemapUrl: string | number): string {
  return `Step ${hasblogposts1a1}/${totalSteps}: Scraping service area sitemap from ${serviceAreaSitemapUrl}`;
}

export function notifyStepXXCompleteScrapedServiceAreaS(hasblogposts1a1: string | number, totalSteps: string | number): string {
  return `Step ${hasblogposts1a1}/${totalSteps} Complete: Scraped service area sitemap`;
}

export function notifyStepXXAnalyzingWordpressServiceAre(hasblogposts1b1: string | number, totalSteps: string | number, serviceAreaSitemapUrl: string | number): string {
  return `Step ${hasblogposts1b1}/${totalSteps}: Analyzing WordPress service area pages from ${serviceAreaSitemapUrl}`;
}

export function notifyStepXXCompleteAnalyzedXServiceAre(stepLabel: string | number, totalSteps: string | number, pageCount: string | number): string {
  return `Analyzed ${pageCount} service area pages (step ${stepLabel} of ${totalSteps})`;
}

export function notifyStepXXGeneratingXServiceAreaPagex(serviceAreaStepNum: string | number, totalSteps: string | number, serviceAreaCount: string | number, serviceareacount1S: string | number): string {
  return `Step ${serviceAreaStepNum}/${totalSteps}: Generating ${serviceAreaCount} service area page${serviceareacount1S}`;
}

export function notifyStepXXCompleteGeneratedXServiceAr(serviceAreaStepNum: string | number, totalSteps: string | number, servicerowsLength: string | number, servicerowsLength1S: string | number): string {
  return `Step ${serviceAreaStepNum}/${totalSteps} Complete: Generated ${servicerowsLength} service area template${servicerowsLength1S}`;
}

export function notifyServiceAreaGenerationFailedX(_errorInstanceofErrorErrorMessageUnknownE: string | number): string {
  return "Service area generation failed";
}

export function notifyStepXXFetchingGscQueryDataForX(
  hasserviceareas32: string | number,
  totalsteps3: string | number,
  _siteName: string | number,
): string {
  return `Fetching GSC (step ${hasserviceareas32}/${totalsteps3})`;
}

export function notifyConnectionSuccessfulX(_resultSiteinfoNameSiteName: string | number): string {
  return "WordPress connected";
}

export function notifyStep23ProcessingXGscKeywordsFilte(gscrecommendationsRecommendedkeywordsLen: string | number): string {
  return `Processing ${gscrecommendationsRecommendedkeywordsLen} GSC keywords, filtering for quick wins`;
}

export function notifyStep2XCompleteSelectedXKeywordsFr(totalsteps3: string | number, totalSelected: string | number, gscrecommendationsRecommendedkeywordsLen: string | number, quickWinsCount: string | number, othersLength: string | number): string {
  return `Step 2/${totalsteps3} Complete: Selected ${totalSelected} keywords from ${gscrecommendationsRecommendedkeywordsLen} total (${quickWinsCount} quick wins in positions 11-20, ${othersLength} others)`;
}

export function notifyStep2XNoGscKeywordsFoundWillUse(totalsteps3: string | number): string {
  return `Step 2/${totalsteps3}: No GSC keywords found. Will use WordPress post titles as keyword sources instead.`;
}

export function notifyStep2XWarningGscAnalysisFailedXC(totalsteps3: string | number, _errorMsg: string | number): string {
  return `GSC analysis failed (step 2/${totalsteps3})`;
}

export function notifyStep2bXAnalyzingXKeywordsWithAiF(totalsteps3: string | number, keywordstoanalyzeLength: string | number): string {
  return `Step 2b/${totalsteps3}: Analyzing ${keywordstoanalyzeLength} keywords with AI for comprehensive insights`;
}

export function notifyKeywordAnalysisFailedForXContinuing(keyword: string | number): string {
  return `Keyword analysis failed for "${keyword}", continuing`;
}

export function notifyStep2bXCompleteAnalyzedXKeywordsW(totalsteps3: string | number, analysisresultsSize: string | number): string {
  return `Step 2b/${totalsteps3} Complete: Analyzed ${analysisresultsSize} keywords with AI (Content Optimizer module)`;
}

export function notifyStep3XGeneratingXBlogPostxUsingA(totalSteps: string | number, blogPostCount: string | number, pluralS: string | number): string {
  return `Generating ${blogPostCount} blog post${pluralS} with AI (step 3 of ${totalSteps})`;
}

export function notifyProcessingXGeneratedBlogPostx(bloggeneratedrowsLength: string | number, bloggeneratedrowsLength1S: string | number): string {
  return `Processing ${bloggeneratedrowsLength} generated blog post${bloggeneratedrowsLength1S}`;
}

export function notifyStepXXCompleteGeneratedXBlogPost(hasserviceareas32: string | number, totalSteps: string | number, blogrowsLength: string | number, blogrowsLength1S: string | number): string {
  return `Step ${hasserviceareas32}/${totalSteps} Complete: Generated ${blogrowsLength} blog post template${blogrowsLength1S}`;
}

export function notifyDownloadedXPostSAsJson(contentresultPostsLength: string | number): string {
  return `Downloaded ${contentresultPostsLength} post(s) as JSON`;
}

export function notifyInterpretedXTaskS(interpretedLength: string | number): string {
  return `Interpreted ${interpretedLength} task(s).`;
}

export function notifyFixRunCompleteXTaskSProcessed(pendingLength: string | number): string {
  return `Fix run complete. ${pendingLength} task(s) processed.`;
}

export function notifyDownloadedXServiceAreaSAsJson(contentresultPostsLength: string | number): string {
  return `Downloaded ${contentresultPostsLength} service area(s) as JSON`;
}

export function notifyMatchedSemrushProjectXXX(resProjectid: string | number, _label: string | number, _hint: string | number): string {
  return `Matched Semrush project ${resProjectid}`;
}

export function notifyFailedToFetchPostsX(_resultError: string | number): string {
  return "Failed to fetch posts";
}

export function notifyFailedToFetchEntitiesX(_errorInstanceofErrorErrorMessageUnknownE: string | number): string {
  return "Failed to fetch entities";
}

export function notifyFailedToFetchPagesX(_resultError: string | number): string {
  return "Failed to fetch pages";
}

export function notifyDownloadedXItemSAsJson(contentresultPostsLength: string | number): string {
  return `Downloaded ${contentresultPostsLength} item(s) as JSON`;
}

export function notifyGmbStatsSavedButApiReportedXUseL(apiWarning: string | number): string {
  return `GMB stats saved but API reported: ${apiWarning}. Use Location ID from Business Profile → Settings → Advanced settings → Copy ID.`;
}

export function notifyEntityPostFailedX(errShort: string | number): string {
  return `Entity post failed: ${errShort}`;
}

export function notifyAcfRestFailedX(short: string | number): string {
  return `ACF REST failed: ${short}`;
}

export function notifyDeletedXSiteS(idsLength: string | number): string {
  return `Deleted ${idsLength} site(s)`;
}

export function notifyConnectionFailedX(resultMessage: string | number): string {
  return `Connection failed: ${resultMessage}`;
}

export function notifySitemapDetectedX(resultSitemapurl: string | number): string {
  return `Sitemap detected: ${resultSitemapurl}`;
}

export function notifyDetectedXEndpointSX(endpointCount: string | number, endpointsList: string | number): string {
  return `Detected ${endpointCount} endpoint(s): ${endpointsList}`;
}

export function notifyEntitySitemapAutoDetectedX(sitemapTail: string | number): string {
  return `Entity sitemap auto-detected: ${sitemapTail}`;
}

export function notifyFailedToFetchScheduledPostsX(resultError: string | number): string {
  return `Failed to fetch scheduled posts: ${resultError}`;
}

export function notifyIndexingXXXOkXErr(progressProcessed: string | number, progressTotal: string | number, progressIndexed: string | number, progressErrors: string | number): string {
  return `Indexing ${progressProcessed}/${progressTotal} (${progressIndexed} ok, ${progressErrors} err)`;
}

export function notifyIndexingDoneXIndexedXErr(resultIndexed: string | number, resultErrors: string | number): string {
  return `Indexing done (${resultIndexed} indexed, ${resultErrors} err)`;
}

export function notifyIndexingFailedX(resultErrorUnknownError: string | number): string {
  return `Indexing failed: ${resultErrorUnknownError}`;
}

export function notifyLoadingXPostsFromSitemap(parseresultUrlsLength: string | number): string {
  return `Loading ${parseresultUrlsLength} posts from sitemap`;
}

export function notifyLoadedXPostsWithDatesXFuture(postsmetadataLength: string | number, futureCount: string | number): string {
  return `Loaded ${postsmetadataLength} posts with dates (${futureCount} future)`;
}

export function notifyFoundXFuturePostxInSitemap(resultFuturecount: string | number, resultFuturecount1S: string | number): string {
  return `Found ${resultFuturecount} future post${resultFuturecount1S} in sitemap`;
}

export function notifyEntitySitemapSetToX(tail: string | number): string {
  return `Entity sitemap set to: ${tail}`;
}

export function notifySuccessfullyAddedXUrlxFromXToKnow(newfilesLength: string | number, newfilesLength1S: string | number, childSitemapUrl: string | number): string {
  return `Successfully added ${newfilesLength} URL${newfilesLength1S} from ${childSitemapUrl} to knowledge base`;
}
