#import "AppDelegate.h"
#import <React/RCTBundleURLProvider.h>

@interface AppDelegate ()
@property(nonatomic, copy) NSDictionary *pendingLaunchOptions;
- (UIWindow *)connectWindowToScene:(UIWindowScene *)scene API_AVAILABLE(ios(13.0));
@end

@implementation AppDelegate

- (BOOL)application:(UIApplication *)application didFinishLaunchingWithOptions:(NSDictionary *)launchOptions
{
  if (@available(iOS 13.0, *)) {
    self.pendingLaunchOptions = launchOptions;
    return YES;
  }
  return [super application:application didFinishLaunchingWithOptions:launchOptions];
}

- (UIWindow *)connectWindowToScene:(UIWindowScene *)scene
{
  // React Native Navigation captures the app delegate's window when it
  // creates the bridge. Bind it to UIKit's scene before starting React.
  if (!self.window) {
    self.window = [[UIWindow alloc] initWithWindowScene:scene];
    [super application:UIApplication.sharedApplication
        didFinishLaunchingWithOptions:self.pendingLaunchOptions];
    self.pendingLaunchOptions = nil;
  } else {
    self.window.windowScene = scene;
    [self.window makeKeyAndVisible];
  }
  return self.window;
}

- (NSURL *)sourceURLForBridge:(RCTBridge *)bridge
{
  return [self bundleURL];
}
 
- (NSURL *)bundleURL
{
#if DEBUG
  return [[RCTBundleURLProvider sharedSettings] jsBundleURLForBundleRoot:@"index"];
#else
  return [[NSBundle mainBundle] URLForResource:@"main" withExtension:@"jsbundle"];
#endif
}

@end

API_AVAILABLE(ios(13.0))
@interface FrigateSceneDelegate : UIResponder <UIWindowSceneDelegate>
@property(nonatomic, strong) UIWindow *window;
@end

@implementation FrigateSceneDelegate

- (void)scene:(UIScene *)scene
    willConnectToSession:(UISceneSession *)session
                 options:(UISceneConnectionOptions *)connectionOptions
{
  if ([scene isKindOfClass:[UIWindowScene class]]) {
    AppDelegate *app = (AppDelegate *)UIApplication.sharedApplication.delegate;
    self.window = [app connectWindowToScene:(UIWindowScene *)scene];
  }
}

@end
