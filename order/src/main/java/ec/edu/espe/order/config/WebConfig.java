package ec.edu.espe.order.config;

import ec.edu.espe.order.security.AuthInterceptor;
import lombok.RequiredArgsConstructor;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

@Configuration
@RequiredArgsConstructor
public class WebConfig implements WebMvcConfigurer {

    private final AuthInterceptor authInterceptor;

    @Override
    public void addInterceptors(InterceptorRegistry registry) {
        // Todo requiere autenticación salvo lo que se excluya aquí.
        registry.addInterceptor(authInterceptor).excludePathPatterns("/health", "/error");
    }
}
