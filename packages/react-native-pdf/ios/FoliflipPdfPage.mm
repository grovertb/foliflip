#import "FoliflipPdfPage.h"
#import "FoliflipPdfFile.h"

#import <React/RCTConversions.h>
#import <react/renderer/components/FoliflipPdfSpec/ComponentDescriptors.h>
#import <react/renderer/components/FoliflipPdfSpec/EventEmitters.h>
#import <react/renderer/components/FoliflipPdfSpec/Props.h>
#import <react/renderer/components/FoliflipPdfSpec/RCTComponentViewHelpers.h>

using namespace facebook::react;

static const CGFloat ZOOM_WIDTH = 2160;
static const CGFloat MAX_AREA = 16e6; // 64 MB
static const CGFloat MAX_SIDE = 4096;

/** The links of a page, as the JSON of a list of NativeLink. */
static NSString *linksOf(PDFDocument *document, PDFPage *page, CGAffineTransform upright, CGSize size)
{
  NSMutableArray *all = [NSMutableArray new];
  for (PDFAnnotation *it in page.annotations) {
    if (![it.type isEqual:@"Link"] || !it.shouldDisplay) continue;
    PDFDestination *place = it.destination ?: ([it.action isKindOfClass:PDFActionGoTo.class] ? ((PDFActionGoTo *)it.action).destination : nil);
    NSURL *url = it.URL ?: ([it.action isKindOfClass:PDFActionURL.class] ? ((PDFActionURL *)it.action).URL : nil);
    NSUInteger index = place.page ? [document indexForPage:place.page] : NSNotFound;
    id to = url.absoluteString ?: (index == NSNotFound ? nil : @(index));
    if (!to) continue;
    CGRect box = CGRectApplyAffineTransform(it.bounds, upright);
    CGFloat left = CGRectGetMinX(box) / size.width, top = CGRectGetMinY(box) / size.height;
    CGFloat right = CGRectGetMaxX(box) / size.width, bottom = CGRectGetMaxY(box) / size.height;
    if (!isfinite(left + top + right + bottom)) continue; // the JSON would throw
    NSArray *line = @[ @(left), @(top), @(right), @(bottom) ];
    // What its author says, or the words under it.
    NSString *label = it.contents.length ? it.contents : [page selectionForRect:it.bounds].string;
    [all addObject:@{@"to" : to, @"label" : label ?: @"", @"lines" : @[ line ]}];
  }
  NSData *json = [NSJSONSerialization dataWithJSONObject:all options:0 error:nil];
  return json ? [[NSString alloc] initWithData:json encoding:NSUTF8StringEncoding] : @"[]";
}

@interface FoliflipPdfPage () <RCTFoliflipPdfPageViewProtocol>
@end

@implementation FoliflipPdfPage {
  UIImageView *_picture;
  /** The last one asked for: what an older one brings is thrown away. */
  NSOperation *_job;
  NSString *_source;
  CGFloat _drawn;
}

+ (ComponentDescriptorProvider)componentDescriptorProvider
{
  return concreteComponentDescriptorProvider<FoliflipPdfPageComponentDescriptor>();
}

- (instancetype)initWithFrame:(CGRect)frame
{
  if (self = [super initWithFrame:frame]) {
    static const auto defaultProps = std::make_shared<const FoliflipPdfPageProps>();
    _props = defaultProps;
    _picture = [UIImageView new];
    _picture.contentMode = UIViewContentModeScaleAspectFit;
    self.contentView = _picture;
  }
  return self;
}

- (const FoliflipPdfPageEventEmitter *)tell
{
  return static_cast<const FoliflipPdfPageEventEmitter *>(_eventEmitter.get());
}

/** After its props or its size change. */
- (void)finalizeUpdates:(RNComponentViewUpdateMask)updateMask
{
  [super finalizeUpdates:updateMask];
  const auto &props = static_cast<const FoliflipPdfPageProps &>(*_props);
  NSString *file = RCTNSStringFromString(props.file);
  NSInteger index = props.pageIndex;
  BOOL enlarged = props.enlarged;
  NSString *source = [NSString stringWithFormat:@"%@ %ld %d", file, (long)index, enlarged];
  if (![source isEqual:_source]) {
    [self clear];
    _source = source;
  }
  // The open pages are drawn first.
  _job.queuePriority = props.open ? NSOperationQueuePriorityHigh : NSOperationQueuePriorityNormal;
  CGSize room = self.bounds.size;
  if (room.width <= 0 || room.height <= 0) return;
  // Above 2.4 pixels per point the eye gains nothing and the memory doubles.
  CGFloat screen = room.width * MIN(_layoutMetrics.pointScaleFactor, 2.4);
  CGFloat width = enlarged ? MAX(ZOOM_WIDTH, screen * 1.5) : screen;
  // A phone on its side needs a larger picture. The old one stays meanwhile.
  if (width <= _drawn * 1.1) return;
  FoliflipPdfFile *pdf = [FoliflipPdfFile fileOf:file];
  if (!pdf) return;
  _drawn = width;
  [_job cancel];
  NSBlockOperation *job = [NSBlockOperation new];
  __weak NSOperation *mine = job;
  __weak FoliflipPdfPage *view = self;
  [job addExecutionBlock:^{
    [view draw:pdf page:index in:CGSizeMake(width, width * room.height / room.width) enlarged:enlarged job:mine];
  }];
  job.queuePriority = props.open ? NSOperationQueuePriorityHigh : NSOperationQueuePriorityNormal;
  _job = job;
  [pdf.jobs addOperation:job];
}

/** On the queue of the file. */
- (void)draw:(FoliflipPdfFile *)pdf page:(NSInteger)index in:(CGSize)room enlarged:(BOOL)enlarged job:(NSOperation *)mine
{
  void (^later)(void (^)(void)) = ^(void (^run)(void)) {
    dispatch_async(dispatch_get_main_queue(), ^{
      if (mine && self->_job == mine && self->_eventEmitter) run();
    });
  };
  PDFPage *page = [pdf.document pageAtIndex:index];
  CGPDFPageRef paper = page.pageRef;
  CGSize size = CGSizeZero;
  CGAffineTransform upright = paper ? FoliflipPdfUpright(paper, &size) : CGAffineTransformIdentity;
  if (size.width <= 0 || size.height <= 0) {
    later(^{ self.tell->onFailed({.reason = "invalid-file", .message = "page " + std::to_string(index + 1) + " is damaged"}); });
    return;
  }
  // A page with other proportions fits inside with its own.
  CGFloat scale = MIN(MIN(room.width / size.width, room.height / size.height), MIN(sqrt(MAX_AREA / size.width / size.height), MAX_SIDE / MAX(size.width, size.height)));
  UIGraphicsImageRendererFormat *format = [UIGraphicsImageRendererFormat new];
  format.scale = 1;
  format.opaque = YES;
  format.preferredRange = UIGraphicsImageRendererFormatRangeStandard;
  CGRect all = CGRectMake(0, 0, MAX(1, floor(size.width * scale)), MAX(1, floor(size.height * scale)));
  UIImage *picture = [[[UIGraphicsImageRenderer alloc] initWithSize:all.size format:format] imageWithActions:^(UIGraphicsImageRendererContext *context) {
    CGContextRef paint = context.CGContext;
    [UIColor.whiteColor setFill];
    CGContextFillRect(paint, all);
    CGContextTranslateCTM(paint, 0, all.size.height);
    CGContextScaleCTM(paint, all.size.width / size.width, -all.size.height / size.height);
    // It turns and cuts the page by itself, and also draws what was added over it, such as a stamp.
    [page drawWithBox:kPDFDisplayBoxCropBox toContext:paint];
  }];
  later(^{
    self->_picture.image = picture;
    self.tell->onDrawn({.width = size.width, .height = size.height});
  });
  if (enlarged || mine.cancelled) return;
  NSString *words = page.string ?: @"";
  NSString *links = linksOf(pdf.document, page, upright, size);
  later(^{ self.tell->onRead({.words = RCTStringFromNSString(words), .links = RCTStringFromNSString(links)}); });
}

/** Frees the picture and forgets what was asked for. */
- (void)clear
{
  [_job cancel];
  _job = nil;
  _source = nil;
  _drawn = 0;
  _picture.image = nil;
}

- (void)prepareForRecycle
{
  [super prepareForRecycle];
  [self clear];
}

@end
