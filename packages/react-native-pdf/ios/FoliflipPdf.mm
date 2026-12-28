#import "FoliflipPdf.h"
#import "FoliflipPdfFile.h"

#import <QuartzCore/QuartzCore.h>

/** Gets a file and opens it. The reason is one of PdfErrorReason. The one of a server has its status: "server 404". */
@interface FoliflipPdfOpening : NSObject <NSURLSessionDownloadDelegate>
@property (nonatomic, copy, nullable) NSString *password;
@property (nonatomic, copy) void (^progress)(int64_t loaded, int64_t total);
@property (nonatomic, copy) void (^done)(FoliflipPdfFile *file, CGSize first);
@property (nonatomic, copy) void (^fail)(NSString *reason, NSString *message);
@property (atomic) BOOL cancelled;
@end

@implementation FoliflipPdfOpening {
  NSURLSession *_session;
  BOOL _ended;
  CFTimeInterval _told;
}

- (void)open:(NSString *)address timeout:(double)timeout
{
  NSString *start = address.lowercaseString;
  if ([start hasPrefix:@"http://"] || [start hasPrefix:@"https://"]) {
    NSURL *url = [NSURL URLWithString:address];
    if (!url) return [self fail:@"unknown" with:@"the address is not valid"];
    NSURLSessionConfiguration *how = NSURLSessionConfiguration.ephemeralSessionConfiguration;
    // Without receiving anything. There is no "forever": a week.
    how.timeoutIntervalForRequest = timeout > 0 ? timeout / 1000 : 7 * 24 * 3600;
    @synchronized(self) {
      if (self.cancelled) return;
      _session = [NSURLSession sessionWithConfiguration:how delegate:self delegateQueue:nil];
      [[_session downloadTaskWithURL:url] resume];
    }
    return;
  }
  NSURL *url = [start hasPrefix:@"file:"] ? [NSURL URLWithString:address] : [NSURL fileURLWithPath:address];
  NSError *error;
  NSData *data = url ? [NSData dataWithContentsOfURL:url options:NSDataReadingMappedIfSafe error:&error] : nil;
  if (data) [self read:data];
  else [self fail:@"unknown" with:error.localizedDescription ?: @"the path is not valid"];
}

- (void)cancel
{
  @synchronized(self) {
    self.cancelled = YES;
    [_session invalidateAndCancel];
  }
}

- (void)fail:(NSString *)reason with:(NSString *)message
{
  if (_ended) return;
  _ended = YES;
  self.fail(reason, message);
}

- (void)read:(NSData *)data
{
  PDFDocument *document = [[PDFDocument alloc] initWithData:data];
  if (!document) return [self fail:@"invalid-file" with:@"it is not a PDF, or it is damaged"];
  if (document.isLocked && !self.password.length) return [self fail:@"password-needed" with:@"it has a password"];
  if (document.isLocked && ![document unlockWithPassword:self.password]) return [self fail:@"password-wrong" with:@"it is not its password"];
  if (!document.pageCount) return [self fail:@"invalid-file" with:@"it has no pages"];
  CGPDFPageRef page = [document pageAtIndex:0].pageRef;
  CGSize first = CGSizeZero;
  if (page) FoliflipPdfUpright(page, &first);
  if (first.width <= 0 || first.height <= 0) return [self fail:@"invalid-file" with:@"its first page is damaged"];
  _ended = YES;
  self.done([[FoliflipPdfFile alloc] initWithDocument:document], first);
}

- (void)URLSession:(NSURLSession *)session
                 downloadTask:(NSURLSessionDownloadTask *)task
                 didWriteData:(int64_t)bytes
            totalBytesWritten:(int64_t)loaded
    totalBytesExpectedToWrite:(int64_t)total
{
  CFTimeInterval now = CACurrentMediaTime();
  if (now - _told < 0.1 && loaded != total) return;
  _told = now;
  self.progress(loaded, MAX(0, total));
}

- (void)URLSession:(NSURLSession *)session downloadTask:(NSURLSessionDownloadTask *)task didFinishDownloadingToURL:(NSURL *)location
{
  NSInteger status = ((NSHTTPURLResponse *)task.response).statusCode;
  if (status < 200 || status > 299) return [self fail:[NSString stringWithFormat:@"server %ld", (long)status] with:[NSString stringWithFormat:@"the server answered %ld", (long)status]];
  // The system deletes the file when this ends. What is mapped stays until it is let go, also if the app is killed.
  NSError *error;
  NSData *data = [NSData dataWithContentsOfURL:location options:NSDataReadingMappedAlways error:&error];
  if (data) [self read:data];
  else [self fail:@"unknown" with:error.localizedDescription];
}

- (void)URLSession:(NSURLSession *)session task:(NSURLSessionTask *)task didCompleteWithError:(NSError *)error
{
  // Without room in the phone, it is not the connection.
  BOOL full = error.code <= NSURLErrorCannotCreateFile && error.code >= NSURLErrorDownloadDecodingFailedToComplete;
  if (error) [self fail:[error.domain isEqual:NSURLErrorDomain] && !full ? @"connection" : @"unknown" with:error.localizedDescription];
  [session finishTasksAndInvalidate];
}

@end

@implementation FoliflipPdf {
  /** What this module opened, by its id: also while it is still opening. */
  NSMutableDictionary<NSString *, FoliflipPdfOpening *> *_openings;
}

+ (NSString *)moduleName
{
  return @"FoliflipPdf";
}

+ (BOOL)requiresMainQueueSetup
{
  return NO;
}

- (instancetype)init
{
  if (self = [super init]) _openings = [NSMutableDictionary new];
  return self;
}

- (void)open:(NSString *)id
        file:(NSString *)file
    password:(NSString *)password
     timeout:(double)timeout
     resolve:(RCTPromiseResolveBlock)resolve
      reject:(RCTPromiseRejectBlock)reject
{
  FoliflipPdfOpening *opening = [FoliflipPdfOpening new];
  __weak FoliflipPdfOpening *weakOpening = opening;
  __weak FoliflipPdf *weakSelf = self;
  opening.password = password;
  opening.progress = ^(int64_t loaded, int64_t total) {
    [weakSelf emitOnProgress:@{@"id" : id, @"loaded" : @(loaded), @"total" : @(total)}];
  };
  opening.done = ^(FoliflipPdfFile *pdf, CGSize first) {
    NSUInteger pageCount = pdf.document.pageCount;
    [FoliflipPdfFile keep:pdf as:id];
    // It was closed while it opened.
    if (!weakOpening || weakOpening.cancelled) [[FoliflipPdfFile take:id] close:^{}];
    resolve(@{@"pageCount" : @(pageCount), @"width" : @(first.width), @"height" : @(first.height)});
  };
  opening.fail = ^(NSString *reason, NSString *message) {
    [weakSelf forget:id];
    reject(reason, message, nil);
  };
  @synchronized(_openings) {
    _openings[id] = opening;
  }
  dispatch_async(dispatch_get_global_queue(QOS_CLASS_USER_INITIATED, 0), ^{
    [opening open:file timeout:timeout];
  });
}

- (FoliflipPdfOpening *)forget:(NSString *)id
{
  @synchronized(_openings) {
    FoliflipPdfOpening *opening = _openings[id];
    [_openings removeObjectForKey:id];
    return opening;
  }
}

- (void)close:(NSString *)id resolve:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject
{
  [[self forget:id] cancel];
  FoliflipPdfFile *file = [FoliflipPdfFile take:id];
  if (file) [file close:^{ resolve(nil); }];
  else resolve(nil);
}

/** React Native goes away, or the app is reloaded. */
- (void)invalidate
{
  NSArray<NSString *> *ids;
  @synchronized(_openings) {
    ids = _openings.allKeys;
  }
  for (NSString *id in ids) {
    [[self forget:id] cancel];
    [[FoliflipPdfFile take:id] close:^{}];
  }
}

- (std::shared_ptr<facebook::react::TurboModule>)getTurboModule:(const facebook::react::ObjCTurboModule::InitParams &)params
{
  return std::make_shared<facebook::react::NativeFoliflipPdfSpecJSI>(params);
}

@end
